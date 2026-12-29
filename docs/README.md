# Documentação do Gabarita

| Documento | Conteúdo |
|---|---|
| [01 — Visão e escopo](01-visao-e-escopo.md) | Objetivo, concursos-alvo, módulos do MVP, o que fica fora |
| [02 — Arquitetura](02-arquitetura.md) | Stack, custo zero, modos de IA, segurança |
| [03 — Modelo de dados](03-modelo-de-dados.md) | Diagrama, tabelas, visões, carga inicial |
| [04 — Regras de estudo](04-regras-de-estudo.md) | Prioridade, domínio, ciclo, cronograma, revisão, simulados, discursivas |
| [05 — Identidade visual](05-identidade-visual.md) | Logo, cores, tipografia, componentes e onde ficam os arquivos |
| [06 — Padrões de código](06-padroes-de-codigo.md) | Estrutura de pastas, camadas, nomenclatura, definição de pronto |
| [07 — Estratégia de testes](07-estrategia-de-testes.md) | Pirâmide de testes, casos obrigatórios, jornadas E2E |
| [Operação](operacao/) | Runbooks: [implantação](operacao/implantacao.md), [catálogo](operacao/catalogo.md) e [backup e restauração](operacao/backup-e-restauracao.md) |
| [Estudos](estudos/) | Análises que antecedem decisões: [nova visão multiusuário](estudos/nova-visao-analise.md) e [viabilidade da TEC Concursos](estudos/viabilidade-tec-concursos.md) |
| [Specs por funcionalidade](specs/) | Plano técnico e critérios de aceite de cada funcionalidade, antes do código |
| [Decisões (ADRs)](adr/) | Registro das decisões de arquitetura e o porquê de cada uma |

## Convenções desta documentação

- A documentação evolui junto com o código: toda mudança de schema ou de regra atualiza o documento correspondente e o `CHANGELOG.md`.
- Decisões que têm alternativas razoáveis viram um ADR em `docs/adr/`, numerado e nunca apagado (se mudar, cria-se um novo ADR que substitui o anterior).
- Fatos tirados de editais citam o edital de origem.
