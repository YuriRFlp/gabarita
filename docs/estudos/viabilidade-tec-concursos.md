# Viabilidade de integração com a TEC Concursos

**Status:** estudo para decisão do dono · **Data:** 2026-12-03 · **Decisão formal:** [ADR-019](../adr/ADR-019-integracao-com-a-tec-concursos.md) (proposto) · **Spec da opção recomendada:** SPEC-014 (rascunho)

Nenhum código e nenhum acesso automatizado à TEC foram feitos. A leitura se limitou a páginas públicas: `robots.txt`, termos de uso, política de privacidade, central de ajuda, tutoriais, lista de matérias e um post do blog. Não houve login, nem abertura de caderno ou de questão. Os trechos abaixo vêm dessa leitura, feita em 2026-12-03. **Antes de citar em documento formal, confira a redação exata na página**, porque a ferramenta de leitura resume e corta citações longas.

## 1. Os três desejos do dono

1. Trazer o próprio histórico e desempenho da TEC.
2. Juntar com o histórico do Gabarita num painel único, que mostre o desempenho real, o que mais erra, e ajuste o plano.
3. Ter o Claude montando cadernos por matéria ou assunto na conta da TEC, com o link salvo nos materiais do assunto.

## 2. Termos de uso: cláusulas relevantes

Fonte: https://www.tecconcursos.com.br/termos-de-uso (sem data de versão na página). Um post do blog de 20/05/2026 (https://www.tecconcursos.com.br/blog/noticias/uso-de-bots-automacoes-tec-concursos/) cita o mesmo conteúdo como "item 17.8". A página foi renumerada depois, e a numeração atual é 18.8.

| Cláusula | Texto (trecho) | Efeito para o Gabarita |
|---|---|---|
| 18.8.1 | "É expressamente proibida a utilização de robôs, scripts, crawlers, spiders, scrapers, agentes autônomos" para "coleta, extração, captura, leitura, reprodução, processamento" de conteúdo | Proíbe qualquer leitura automatizada, inclusive das páginas de desempenho |
| 18.8.2 | A proibição "aplica-se inclusive quando a ferramenta for acionada diretamente pelo próprio usuário" | **Fecha a opção (b):** o Claude no Chrome do dono, rodado por ele, é exatamente esse caso |
| 18.8.3 | Proíbe que conteúdos "sejam acessados, processados, utilizados para treinamento" em IA de terceiros sem autorização escrita | Também alcança o Claude lendo páginas da TEC |
| 18.8.4 | Abrange "extensões de navegador, plugins, integrações, aplicativos ou ferramentas de terceiros" não autorizados | Fecha (b) e (c) por extensão de navegador |
| 18.8.5 | CAPTCHA acionado "poderá ser considerado indício de utilização indevida" | Risco de bloqueio mesmo com uso esporádico |
| 18.8.6 | Sanções: "suspensão temporária da conta, bloqueio preventivo de acesso", "cancelamento da assinatura e adoção das medidas judiciais e extrajudiciais cabíveis" | Risco direto para a conta paga do dono |
| 18.7 | "É proibido o compartilhamento de contas entre usuários" | Também fecha a opção (d) |
| 20.1 | Comentários, material teórico e base de dados protegidos pela Lei 9.610/98, "sendo proibida a reprodução total ou parcial do conteúdo citado, por qualquer meio ou processo" | Proíbe copiar questões ou comentários para o Gabarita |
| 22.9 | "Os logs de acessos e atividades do usuário no sistema são armazenados e, se necessário, monitorados." | Automação seria detectável |

O post do blog acrescenta que "qualquer dispositivo automatizado no acesso ao site será interpretado como burla", menciona "medidas legais (cíveis e criminais)" e orienta falar com o suporte antes de usar qualquer integração.

`robots.txt` (lido em 2026-12-03): bloqueia `/caderno/*`, `/questoes`, `/conteudo/*` e `/download/*` para todos os agentes.

## 3. Recursos oficiais

| Recurso | Existe? | Fonte |
|---|---|---|
| Exportação de histórico ou estatísticas (CSV, PDF, Excel) | **Não encontrada.** A central de ajuda tem um tópico "Estatísticas" (não aberto) e os tutoriais têm "Impressão", sem formato | https://www.tecconcursos.com.br/ajuda, https://www.tecconcursos.com.br/ajuda/tutoriais-tec-concursos |
| API pública ou de parceiros | **Não encontrada** | Termos, ajuda, tutoriais, blog |
| Integração oficial com outros aplicativos | **Não encontrada.** Existe um script de terceiros que exporta cadernos, que não é oficial e viola a cláusula 18.8 | idem |
| Caderno com filtros (matéria, assunto, banca, órgão, cargo, ano) | **Sim**, criado pela interface. Há tutoriais de filtros e um recurso "Copiar Filtros" | Tutoriais |
| Link público de caderno | **Não encontrado.** O `robots.txt` bloqueia `/caderno/*`, o que sugere endereço privado | `robots.txt` |
| Direito de acesso aos próprios dados (LGPD) | **Sim:** acesso, correção, exclusão e revogação de consentimento, pela seção 6 da política. **Portabilidade não é mencionada.** Pedido por faleconosco@tecconcursos.com.br; encarregado em juridico@tecconcursos.com.br | https://www.tecconcursos.com.br/politica-de-privacidade |
| Taxonomia | Lista plana de 145 matérias, com assuntos dentro de cada matéria. A profundidade da hierarquia de assuntos não foi encontrada | https://www.tecconcursos.com.br/materias/ |

**Conclusão:** como não há exportação oficial, o "caminho preferido" do prompt (importar uma exportação) não existe hoje. Há dois caminhos legítimos para obter o dado: (1) o dono **lê a própria tela de estatísticas e digita** os números num formulário do Gabarita; (2) o dono **pede à TEC os próprios dados pela LGPD** (art. 18, II e V). A política não promete portabilidade, mas o direito de acesso existe. O resultado e o formato são incertos.

## 4. Comparação das opções

Escala: baixo, médio, alto.

| Critério | (a) Importação manual | (b) Claude no navegador lê o desempenho | (c) Claude cria cadernos | (d) Raspagem pelo servidor |
|---|---|---|---|---|
| Risco nos termos | **Baixo**: o dado é do próprio usuário, lido e digitado por ele (sem reprodução de conteúdo, só números) | **Alto**: proibido pelas cláusulas 18.8.1, 18.8.2, 18.8.3 e 18.8.4 | **Alto**: proibido pelas cláusulas 18.8.1, 18.8.2 e 18.8.4 (agente autônomo operando a conta) | **Alto**: 18.7, 18.8 |
| Risco para a conta | Nenhum | Suspensão ou cancelamento (18.8.6); o CAPTCHA conta como indício (18.8.5) | Idem | Idem, e para todas as contas usadas |
| Fragilidade | Baixa (formulário do Gabarita) | Alta (quebra a cada mudança de tela) | Alta | Alta |
| Esforço de implementação | Baixo | Médio | Médio | Alto |
| Privacidade | O dado só passa pelo usuário | O Claude vê a sessão logada | Idem | O servidor guarda credenciais de terceiros |
| Funciona para outros usuários | Sim, cada um com o próprio dado | Só para quem roda o Claude no navegador | Idem | — |
| **Veredito** | **Recomendada** | **Descartada pelos termos** | **Descartada pelos termos** na forma automatizada; ver a alternativa abaixo | **Descartada** (já era, pelo prompt) |

**Por que (d) é descartada:** exigiria guardar senha ou cookie de terceiros no servidor do Gabarita, o que contraria o ADR-014 (nenhum segredo de terceiros), a cláusula 18.7 (compartilhamento de conta) e a 18.8 (robôs). Uma única conta bloqueada tiraria a funcionalidade de todos.

### Alternativa para os cadernos (desejo 3)
O Gabarita não cria o caderno, mas gera a **receita do caderno**: para cada assunto, a lista de filtros da TEC (matéria, assunto, banca e cargo do alvo, anos) a partir do mapa de assuntos (§ 6). O dono cria o caderno na TEC, à mão, em cerca de um minuto, e cola o endereço no Gabarita. O link fica **na conta dele** (como `note` pessoal ligada ao assunto), nunca como material de referência, porque só abre para quem está logado na TEC. Não há automação de nenhuma das duas partes.

## 5. Formato da importação (qualquer opção futura)

O que vem da TEC entra **agregado por assunto e período**, nunca como cópia de questão:

| Campo | Exemplo |
|---|---|
| origem | `tec` |
| matéria e assunto da TEC (texto como aparece na tela) | "Banco de Dados" / "SQL" |
| assunto do Gabarita (pelo mapa) | `banco_dados` |
| período (início e fim) | 2026-11-01 a 2026-11-30 |
| questões feitas, acertos, erros | 120, 84, 36 |
| data da importação, lote | 2026-12-03, uuid |

Hoje, sem exportação, a entrada é um formulário com uma linha por assunto da TEC, que o usuário preenche lendo a tela de estatísticas dele. Também aceita colar um CSV no mesmo formato (por exemplo, montado à mão numa planilha). Se a TEC passar a oferecer exportação oficial, o leitor dela entra no mesmo esquema (SPEC-014).

## 6. Mapa de assuntos TEC → Gabarita

- Tabela de referência `external_subject_map(source, external_subject, external_topic, topic_id, subtopic_id nullable)`, mantida no JSON versionado pelo administrador (ADR-004), com entradas criadas **a partir dos rótulos que os usuários digitam** (o Gabarita não lê a taxonomia da TEC).
- Rótulo sem mapeamento: a linha é aceita e fica "sem assunto", fora do domínio, até haver mapeamento. O usuário pode sugerir o assunto, mas a sugestão só vale para ele (sobreposição pessoal, ADR-011) até o administrador aprovar no JSON.
- Um assunto da TEC pode mapear para um subtópico (mais fino) ou só para o assunto. Um rótulo da TEC que cobre dois assuntos do Gabarita é mapeado para o principal; dividir proporcionalmente inventaria dado.

## 7. Contar duas vezes

1. **Importação sobre importação:** chave única `(user_id, source, external_subject, external_topic, period_start, period_end)`. Reimportar o mesmo período substitui; período que se sobrepõe a outro já importado é recusado com mensagem, para o usuário escolher qual vale.
2. **Registro manual sobre importação:** quando o usuário conclui um item do plano dizendo "fiz 20 questões na TEC", isso grava uma prática externa **provisória**. Uma importação da TEC que cobre aquele dia **substitui** as provisórias do mesmo assunto e período. A regra fica no `domain/` e é testada.
3. **Gabarita × TEC:** uma questão respondida no Gabarita nunca vem da TEC (são bancos distintos), então não há sobreposição entre `answers` e `external_practice`.

## 8. Quanto o dado externo pesa

- **Domínio:** `taxa_firme = (firme_int + λ × acertos_ext) / (respondidas_int + λ × feitas_ext)`, com λ = 0,5 (Q-20). O desconto existe porque o dado externo não informa a confiança: um acerto no chute conta como acerto. Mesma janela de 60 dias, pelo fim do período importado.
- **Prioridade:** não muda (vem de incidência e pesos).
- **Urgência e replanejamento:** usam o domínio combinado. A regra de "queda de desempenho" (SPEC-011) só dispara com pelo menos 10 respostas **internas** no período, para um lote externo grosso (um mês inteiro numa linha) não reabrir um assunto sozinho.
- **Painel:** mostra as duas origens separadas e a combinada.

## 9. Multiusuário
Cada usuário só traz os próprios dados, por conta própria. O Gabarita **nunca** acessa a TEC em nome de ninguém, não guarda credencial de terceiros e não tem robô. A receita de caderno é gerada a partir do catálogo e do mapa, sem consultar a TEC.

## 10. Recomendação

1. Implementar a **opção (a)** como digitação assistida e colagem de CSV de agregados por assunto e período (SPEC-014), mais a **receita de caderno** com o link colado pelo usuário.
2. **Descartar (b) e (c)** pelos termos de uso (cláusulas 18.8.1 a 18.8.4, com sanção na 18.8.6). Reavaliar só se a TEC autorizar por escrito (a cláusula 18.8.3 prevê autorização) ou publicar uma API.
3. Opcional, por conta do dono: pedir à TEC os próprios dados pela LGPD e, se vier um arquivo, avaliar um leitor para ele.
4. Escrever ao suporte da TEC perguntando se há exportação de estatísticas ou API de parceiros, como o próprio blog orienta. Um "sim" muda a recomendação.

**Fase do plano:** 7, depois do painel. Nada disso bloqueia as fases 1 a 6.
