# ADR-018 — Licença do banco de questões num serviço multiusuário

**Status:** aceito — opção (A), decisão do dono em 2026-12-03 (Q-18) · **Data:** 2026-12-03 · **Origem:** [análise da nova visão](../estudos/nova-visao-analise.md) (A-1, C-8, Q-1, Q-12, Q-18, Q-21) · **Revê:** a premissa "com uso pessoal, o banco não é redistribuído; se virar multiusuário, rever" da [SPEC-006](../specs/SPEC-006-banco-de-questoes.md) § 8, P2

> **Decisão do dono (2026-12-03): opção (A)**, texto integral de provas oficiais, só da fonte oficial, com atribuição e link para o PDF original. Valem os pontos comuns da seção "Opções": o banco nunca entra no repositório público (fica fora do Git, conforme "Onde fica o banco") e inéditas por IA ficam fora. Com o cadastro fechado (ADR-014, Q-3), as questões só são vistas pelo dono e por uma conta de teste dele. Recomendação registrada: rever esta decisão, com conferência jurídica e as verificações pendentes da última seção, antes de abrir o cadastro (SPEC-015).
>
> Texto original da análise: este ADR registra a análise e as opções. **Não decide.** A escolha é do dono do projeto, idealmente depois das verificações pendentes da última seção e, se possível, de uma conversa com alguém da área jurídica. Nada aqui é parecer jurídico.

## Contexto
A SPEC-006 (esqueleto) planejou importar provas reais publicadas pelas bancas, com extração assistida pela IA no modo manual, e completar lacunas com questões inéditas geradas por IA. A premissa era o uso pessoal (ADR-005): o banco não seria redistribuído. A visão multiusuária (`ADR-014-multiusuario-e-lgpd.md`) muda isso: qualquer questão em tabela de referência passa a ser **exibida a terceiros**, e o dono responde pessoalmente pelo que a plataforma mostra (R-10 da análise). Além disso:

- **O repositório é público.** Nada que seja texto de prova pode entrar nele.
- **Inéditas por IA** contrariam a regra "a IA não inventa conteúdo de estudo" (C-8; ADR-017, `ADR-017-politica-de-materiais-e-resumos.md`). A recomendação é retirá-las (Q-12).
- **O banco de 900 questões citado pelo dono não foi encontrado** (A-1): não está em nenhum commit, PR, branch remota nem nesta máquina. As tabelas `papers`, `questions` e `question_topics` existem vazias desde a migração inicial. Enquanto ele não aparecer (Q-1), este ADR trata o banco como inexistente.

### Fatos pesquisados em 2026-12-03
Leitura feita com ferramenta que resume páginas. **Antes de citar em documento formal ou de decidir, confira a redação literal nas fontes.**

**Lei 9.610/1998** (https://www.planalto.gov.br/ccivil_03/leis/l9610.htm):
- Art. 7º: são obras protegidas as "criações do espírito", expressas por qualquer meio.
- Art. 8º: não são objeto de proteção, entre outros, "I – as idéias, procedimentos normativos, sistemas, métodos…" e "IV – os textos de tratados ou convenções, leis, decretos, regulamentos, decisões judiciais e demais atos oficiais".
- Art. 29: a reprodução, parcial ou integral, depende de autorização prévia e expressa do autor.
- Art. 33: ninguém pode reproduzir obra que não pertença ao domínio público a pretexto de anotá-la, comentá-la ou melhorá-la, sem permissão do autor. Relevante para "questão com comentário".
- Art. 46, III (citação de passagens de qualquer obra para fins de estudo, crítica ou polêmica, na medida justificada e com indicação do autor e da origem) e VIII (reprodução de pequenos trechos, quando não é o objetivo principal da obra nova e não prejudica a exploração normal da obra). **Texto literal dos incisos do art. 46 a conferir no Planalto**; o resumo acima é paráfrase.

**TJSP, 3ª Câmara de Direito Privado, Apelação nº 1112376-68.2021.8.26.0100**, por maioria, relator designado Des. Carlos Alberto de Salles. Fontes: notícia do TJSP de 05/04/2024 (https://www.tjsp.jus.br/Noticias/Noticia?codigoNoticia=97809) e Conjur de 08/04/2024 (https://conjur.com.br/2024-abr-08/questoes-de-prova-nao-tem-protecao-de-direito-autoral-diz-tj-sp/). Associações responsáveis por exames de certificação do mercado financeiro processaram um curso que reutilizava as questões. O pedido foi julgado improcedente: o banco de questões não foi considerado base de dados protegida e as questões individuais careceriam de originalidade; a decisão menciona a transparência das provas. **Ressalvas:** decisão de 2º grau, por maioria; trata de certificação privada, não de concurso público; o acórdão não foi lido (só as notícias); não se verificou se houve recurso nem trânsito em julgado.

**Não foi encontrada** decisão envolvendo banca de concurso contra agregadores (Qconcursos, TEC, Gran), nem decisão do STJ sobre o tema.

**Cláusulas das bancas sobre reprodução das provas:**

| Banca | Cláusula encontrada | Publica cadernos de graça no próprio site? |
|---|---|---|
| Cebraspe | Pista **não verificada** de rodapé: "É permitida a reprodução deste material apenas para fins didáticos, desde que citada a fonte" | Sim |
| FGV | Não encontrada | Sim |
| FCC | Não encontrada | Não verificado |
| Vunesp | Não encontrada | Não verificado |
| Fumarc | Não encontrada | Não verificado |
| IBFC | Não encontrada | Não verificado |
| Instituto AOCP | Não encontrada | Não verificado |

**TEC Concursos, cláusula 20.1 dos termos de uso:** comentários, material teórico e base de dados da TEC são protegidos pela Lei 9.610/1998, com reprodução proibida. Por isso **nada vem de agregadores**, em nenhuma opção (ver também o [ADR-019](ADR-019-integracao-com-a-tec-concursos.md)).

**Prova organizada pelo próprio tribunal como "ato oficial"** (art. 8º, IV): tese plausível, **não testada** em juízo, até onde a pesquisa alcançou.

## Opções

Pontos comuns a todas as opções:
- **Fonte só oficial:** PDF da prova e gabarito publicados pela banca ou pelo órgão. Nada de agregadores, nem de comentários de terceiros.
- **O banco nunca entra no repositório público** (ver "Onde fica o banco", abaixo).
- **Inéditas por IA ficam fora** (opção E, descartada).

### (A) Texto integral de provas oficiais, com atribuição
Exibir enunciado, alternativas e gabarito oficial das provas, só da fonte oficial da banca ou do órgão, com atribuição (banca, órgão, ano, cargo) e link para o PDF original. Sem comentários de terceiros. Canal de retirada mediante pedido do titular (e-mail na página de termos), com retirada em prazo curto. Lista de bancas excluídas quando houver cláusula proibitiva **verificada** no caderno ou no site.

### (B) Cada usuário importa as próprias provas
As questões passam a ser **pessoais**: `papers`, `questions` e `question_topics` ganham `user_id`, RLS de dono e `content_hash` único por usuário. Cada um extrai (modo manual) as provas que quiser e só ele vê. O Gabarita não exibe prova a terceiros.

### (C) Questão por referência, sem texto
O Gabarita guarda, por questão: banca, órgão, ano, cargo, número da questão, link para o PDF oficial, **gabarito oficial** (dado factual: uma letra ou C/E), situação de anulada e a classificação por assunto e subtópico (trabalho próprio). **Não guarda enunciado nem alternativas.** O usuário abre o PDF oficial, lê a questão lá e registra no Gabarita a resposta e a confiança; o Gabarita corrige pelo gabarito e alimenta domínio, cartões e plano normalmente.

### (D) Só provas de órgão público ou com licença explícita
Exibir texto integral apenas de provas organizadas pelo próprio órgão (tese do ato oficial, art. 8º, IV) ou de bancas com licença explícita de reprodução verificada. O resto fica de fora.

### (E) Questões inéditas geradas por IA
**Descartada** pela regra "a IA não inventa conteúdo" (C-8, ADR-017). Aparece aqui só para registro.

### Comparação

| Critério | (A) Texto integral oficial | (B) Pessoal por usuário | (C) Por referência | (D) Só ato oficial ou licença |
|---|---|---|---|---|
| Risco jurídico | **Médio**: o precedente do TJSP ajuda, mas é de 2º grau, por maioria e sobre certificação privada; cláusulas das bancas não conferidas | **Baixo a médio**: o Gabarita hospeda cópia feita pelo usuário; semelhante a um caderno pessoal na nuvem, mas o serviço facilita a cópia | **Baixo**: só dado factual (gabarito) e classificação própria; o texto fica na fonte oficial | **Baixo a médio**: depende de tese não testada (ato oficial) ou de licença verificada |
| Valor para o estudo | **Alto**: prática fluida, no formato real, com diagnóstico possível | **Médio**: cada usuário recomeça do zero; quem não importa fica sem questões | **Médio**: prática real, mas com atrito (alternar entre PDF e Gabarita); itens Cebraspe com texto-base comum ficam razoáveis, múltipla escolha longa cansa | **Baixo a médio**: poucas provas de TI são organizadas pelo próprio tribunal; a maioria é de banca |
| Esforço | Médio: extração assistida, conferência, canal de retirada, lista de exclusão | Alto para o usuário (extrair cada prova); médio no código (RLS pessoal, importação no app) | **Baixo**: catalogar número, gabarito e assunto é mais rápido que extrair texto | Médio, mais a pesquisa de licença e de autoria de cada prova |
| Custo | Zero; o texto ocupa parte do banco de 500 MB (tamanho a estimar na SPEC-006) | Zero; cresce com o número de usuários × provas, risco maior para os 500 MB | Zero; ocupação mínima | Zero |
| Dependência do repositório público | Nenhuma, se o banco ficar fora do Git | Nenhuma | Nenhuma | Nenhuma |
| Exposição do dono (R-10) | A maior das quatro | Menor, mas o serviço hospeda cópias | A menor | Baixa |

### Recomendação do documento-mestre (para o dono decidir)
**(C) agora**, porque tem o menor risco, o menor esforço e destrava a prática por assunto com questões reais. **Reavaliar (A)** para as bancas sem cláusula proibitiva verificada depois de (1) conferir os rodapés dos cadernos de cada banca, (2) ler o acórdão do TJSP e (3), idealmente, consultar alguém da área jurídica. (C) e (A) usam o mesmo cadastro de provas e o mesmo gabarito; passar de (C) para (A) é acrescentar texto, sem refazer a classificação.

**A decisão é do dono.** Este ADR fica `proposto` até ele escolher uma opção (ou uma combinação, por banca).

## Onde fica o banco (vale para A, C e D)
**Proposta:** o JSON-fonte das provas fica numa **pasta privada da máquina do dono, fora do Git** (por exemplo, dentro da pasta sincronizada já usada para os backups, ver ADR-009), e a carga é feita **pelo dono, da máquina local, direto no banco de produção**, por um script dedicado (`questions:load`, nome a confirmar na SPEC-006), com a senha do banco só na sessão do terminal, como o `db:push` do ADR-008. O seed (`supabase/seed.sql`) **não** recebe questões. O backup do banco cobre a cópia em produção; a pasta privada cobre a fonte.

| Alternativa | Custo | Prós | Contras |
|---|---|---|---|
| **Pasta privada local + carga pelo dono (proposta)** | Zero | Nada passa pelo GitHub; mesmo modelo do `db:push` | Sem revisão por PR; versionamento só pelo histórico da pasta sincronizada |
| Repositório Git **privado** separado (GitHub gratuito) | Zero | Histórico e revisão por PR | Risco de alguém torná-lo público por engano; mais um repositório e uma credencial a guardar |
| Inserção pela aplicação (tela de importação do administrador) | Zero | Sem script | Exige `is_admin()` e tela, que o ADR-017 e o ADR-014 evitam por ora |

Na opção (B), não há banco central: cada usuário importa pela aplicação, para a própria conta.

## Consequências
- **O que a decisão desbloqueia na SPEC-006:** a reescrita completa da spec. Com (C), `questions.statement` e `questions.options` deixam de ser obrigatórios (ou nasce uma tabela de questões por referência), `content_hash` passa a ser calculado sobre banca, órgão, ano, cargo e número, e a interface de prática ganha o modo "responder olhando o PDF". Com (B), as três tabelas viram pessoais. Com (A) ou (D), o esquema atual serve quase como está. Em todos os casos: P2 perde a opção B (inéditas, Q-12), P3 fica respondida ("fora do Git, carga local pelo dono") e a extração pela IA no modo manual fica restrita ao administrador (exceto em B).
- **O que desbloqueia no onboarding (Q-21):** o diagnóstico curto com questões reais. Com (A), é viável no próprio fluxo; com (C), é possível, mas pede abrir PDFs durante o cadastro, o que provavelmente o adia para depois do onboarding; com (B), só existe depois que o usuário importar provas. Até a decisão, o ponto de partida é só a autoavaliação (recomendação de Q-21).
- **RLS:** em (A), (C) e (D), `papers`, `questions` e `question_topics` são referência, só com `select` para autenticados e sem política de escrita (ADR-014). Em (B), passam a ter `user_id`, FK para `auth.users` com `on delete cascade` e política `owner_*`.
- A política de privacidade e os termos de uso (SPEC-015) passam a ter a seção de retirada de conteúdo mediante pedido, se a escolha for (A) ou (D).
- Comentários de questões, se um dia existirem, seguem o ADR-017: nada copiado de terceiros, e comentário da IA só com fonte.
- Se o banco de 900 questões aparecer (Q-1), ele **não volta para o repositório público** em nenhum caso; a origem de cada questão precisa ser conferida antes de qualquer carga. Questões vindas de agregador ficam de fora.

## Verificações pendentes antes de decidir
1. **Ler o acórdão** da Apelação nº 1112376-68.2021.8.26.0100 no portal do TJSP (fundamentos da maioria, voto vencido) e verificar se houve recurso ao STJ e trânsito em julgado.
2. **Abrir cadernos de prova de TI de cada banca** (Cebraspe, FCC, FGV, Vunesp, Fumarc, IBFC, Instituto AOCP, e as que entrarem no catálogo, como Quadrix, Consulplan e Ibade) e transcrever o rodapé ou aviso de reprodução, com data e link. Confirmar a pista do Cebraspe.
3. **Ler os termos de uso do Qconcursos** num navegador (não foram lidos nesta pesquisa), só para registro: em nenhuma opção se copia de agregador.
4. **Conferir literalmente** o art. 46, III e VIII, e o art. 33 da Lei 9.610/1998 no Planalto.
5. Procurar de novo decisões envolvendo banca de concurso público (não certificação) e agregadores, inclusive no STJ.
6. Para (D): levantar quais provas de TI dos tribunais do catálogo foram organizadas pelo próprio órgão.
7. Se possível, ouvir alguém da área jurídica sobre (A) e (D).
