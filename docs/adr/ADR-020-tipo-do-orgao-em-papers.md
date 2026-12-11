# ADR-020 — Tipo do órgão da prova como coluna em `papers`

**Status:** aceito · **Data:** 2026-11-20 · **Origem:** [SPEC-006](../specs/SPEC-006-banco-de-questoes.md) § 2.2 (lacuna a)

## Contexto
O dono decidiu que a prática por assunto funciona em camadas (SPEC-006, P1 a): a camada 1 usa questões de **tribunais** e é o padrão; a camada 2 acrescenta questões da mesma banca em **qualquer órgão que cobre TI**, só em assuntos técnicos. Questões de outras áreas (fora de TI) não entram.

Hoje `papers` guarda `agency` como texto livre (ex.: `'TRT-3'`) e `exam_id` só quando a prova é de um dos 14 concursos acompanhados em `exams`. Não há como saber, por dado, se uma prova de outro órgão é de tribunal ou não. `exams` deve continuar só com os concursos-alvo, porque alimenta a prioridade (doc 04) e os pesos (SPEC-005, ADR-011).

"Tribunal" aqui significa órgão do Poder Judiciário, inclusive os conselhos (CNJ, CJF, CSJT), que cobram os mesmos normativos; tribunais de contas não são do Judiciário.

## Decisão
- Novo enum `agency_kind` (`court`, `other`) e coluna `papers.agency_kind not null default 'court'`, informada em toda importação (o JSON da extração a exige; o padrão só existe para a migração ser aditiva).
- A área do cargo **não** é modelada: só se importam provas de cargos de TI (regra da importação, dita no prompt e conferida na prévia).
- `agency` continua texto livre. Para reduzir grafias diferentes, o prompt de extração lista os órgãos já usados.
- Inéditas não têm prova e entram na camada 1 (P1 e); a regra das camadas fica no domínio (`isPracticeEligible`, `filterPracticeCandidates`), não no banco.

## Alternativas consideradas
- **Tabela de referência de órgãos** (`agencies`: id, nome, tipo, UF), com `papers.agency_id`: normaliza a grafia e permitiria estatísticas por órgão. Exige uma fonte para os dados (JSON e seed, ou cadastro pela interface), migração em duas etapas para trocar `agency` e a chave única de `papers`, e uma tela a mais. Sem uso concreto além do tipo, é custo antecipado. Fica como evolução: se o painel (módulo 7) pedir dados por órgão, um novo ADR cria a tabela e migra `agency_kind` para ela.
- **Derivar o tipo pelo nome do órgão** (prefixos TRT, TRF, TJ, TRE…): sem migração, mas frágil (tribunal de contas começa com "T", conselhos não, grafias variam) e a regra ficaria escondida num padrão de texto.
- **Cadastrar todo órgão em `exams`**: misturaria concursos-alvo com provas de treino e afetaria prioridade e pesos. Descartada pelo dono.
- **Tipo do órgão em cada questão**: redundante com a prova e sem sentido para inéditas.

## Consequências
- A camada é um filtro simples sobre `papers.agency_kind`, testável no domínio.
- A grafia do órgão pode variar entre provas; a unicidade `(exam_board_id, agency, year, position)` só pega repetições escritas igual. Mitigação pelo prompt; aceito para uso pessoal.
- Uma mudança futura para tabela de órgãos é uma migração de expansão e contração, registrada em novo ADR.
