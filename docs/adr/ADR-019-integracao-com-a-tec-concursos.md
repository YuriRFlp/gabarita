# ADR-019 — Integração com a TEC Concursos por importação manual de agregados

**Status:** proposto — **aguarda decisão do dono (Q-19)** · **Data:** 2026-12-03 · **Origem:** [viabilidade-tec-concursos.md](../estudos/viabilidade-tec-concursos.md) e [análise da nova visão](../estudos/nova-visao-analise.md) (C-15, Q-19, Q-20) · **Spec da opção recomendada:** SPEC-014 (rascunho)

## Contexto
O dono assina a TEC Concursos e quer: (1) trazer o próprio histórico e desempenho de lá; (2) juntá-lo ao histórico do Gabarita num painel único que ajuste o plano; (3) ter o Claude montando cadernos por assunto na conta da TEC, com o link salvo no assunto.

O estudo de viabilidade (leitura só de páginas públicas em 2026-12-03, sem login nem acesso automatizado) concluiu:

- **Não há exportação oficial** de histórico ou estatísticas, **nem API** pública ou de parceiros, **nem integração oficial**. A política de privacidade garante acesso, correção e exclusão de dados pela LGPD, mas não menciona portabilidade.
- **Os termos de uso** (https://www.tecconcursos.com.br/termos-de-uso, sem data de versão) proíbem:
  - 18.8.1: robôs, scripts, crawlers, scrapers e agentes autônomos para coletar, ler, reproduzir ou processar conteúdo;
  - 18.8.2: inclusive "quando a ferramenta for acionada diretamente pelo próprio usuário";
  - 18.8.3: acesso ou processamento por IA de terceiros sem autorização escrita;
  - 18.8.4: extensões de navegador, plugins, integrações e ferramentas de terceiros não autorizadas;
  - 18.8.6: sanções que vão da suspensão ao cancelamento da assinatura e a medidas judiciais;
  - 18.7: compartilhamento de contas;
  - 20.1: reprodução de comentários, material teórico e base de dados.
- O `robots.txt` bloqueia `/caderno/*`, `/questoes`, `/conteudo/*` e `/download/*`.

O relatório cita a redação lida em 2026-12-03 e pede conferir o texto exato na página antes de citação formal, porque a ferramenta de leitura resume.

## Decisão

### 1. Política geral (vale para qualquer site de terceiros)
- **O Gabarita nunca acessa site de terceiros em nome do usuário**: sem robô, sem raspagem, sem extensão, sem agente operando conta alheia.
- **O Gabarita nunca guarda credenciais de terceiros** (senha, cookie, token de sessão), em linha com o `ADR-014-multiusuario-e-lgpd.md`.
- **Dado externo entra só pelas mãos do usuário** e **agregado** (números por assunto e período), nunca como cópia de questão, comentário ou material.
- A checagem de links do ADR-017 (`materials:check`) não é exceção a esta regra: ela só testa se endereços públicos que o próprio projeto cita respondem, sem login e sem ler conteúdo de conta de usuário.

### 2. Opção adotada: (a) importação manual de agregados
- **Digitação assistida:** um formulário com uma linha por assunto da TEC, que o usuário preenche lendo a própria tela de estatísticas: matéria e assunto da TEC (texto como aparece), período (início e fim), questões feitas, acertos e erros.
- **Colagem de CSV** no mesmo formato (por exemplo, montado à mão numa planilha), validado por esquema Zod, com limite de tamanho por importação (R-14).
- Os dados vão para `external_practice` (tabela pessoal, `user_id`, RLS de dono), com origem `tec`, data da importação e lote.
- Se a TEC passar a oferecer exportação oficial, um leitor dela entra no mesmo esquema.

### 3. Receita de caderno (desejo 3, sem automação)
O Gabarita não cria cadernos. Para cada assunto, gera a **receita**: a lista de filtros a usar na TEC (matéria, assunto, banca e cargo do alvo, anos), a partir do catálogo e do mapa de assuntos, sem consultar a TEC. O usuário cria o caderno na TEC, à mão, e cola o endereço no Gabarita. O link fica como **`note` pessoal** ligada ao assunto (tabela `notes`, ADR-017 § 7), nunca como material de referência, porque só abre para quem está logado.

### 4. Mapa de assuntos
- `external_subject_map(source, external_subject, external_topic, topic_id, subtopic_id anulável)` é **dado de referência no JSON versionado** (ADR-004), mantido pelo administrador e carregado pelo seed. Caminho exato do arquivo a definir na SPEC-014.
- As entradas nascem **dos rótulos que os usuários digitam**; o Gabarita não lê a taxonomia da TEC.
- Rótulo sem mapeamento: a linha é aceita e fica "sem assunto", fora do domínio, até haver mapeamento. O usuário pode sugerir um assunto, que vale **só para ele** (sobreposição pessoal, ADR-011) até o administrador aprovar no JSON.
- Rótulo que cobre dois assuntos do Gabarita é mapeado para o principal; não se divide proporcionalmente, porque isso inventaria dado.

### 5. Não contar duas vezes
1. **Importação sobre importação:** chave única `(user_id, source, external_subject, external_topic, period_start, period_end)`. Reimportar o mesmo período substitui; período que se sobrepõe a outro já importado é recusado com mensagem, para o usuário escolher qual vale.
2. **Registro manual sobre importação:** "fiz 20 questões na TEC", informado ao concluir um item do plano, grava uma prática externa **provisória**; uma importação que cubra aquele dia e assunto a substitui.
3. **Gabarita × TEC:** bancos distintos, sem sobreposição entre `answers` e `external_practice`.

As regras 1 e 2 são regra de negócio: ficam no `domain/`, puras e testadas.

### 6. Peso do dado externo
`taxa_firme = (firme_int + λ × acertos_ext) / (respondidas_int + λ × feitas_ext)`, com **λ = 0,5** (Q-20), porque o dado externo não informa a confiança (um chute certo conta como acerto). Mesma janela de 60 dias do doc 04, contada pelo fim do período importado. A prioridade não muda. A regra de queda de desempenho do replanejamento só dispara com pelo menos 10 respostas **internas** no período. O painel mostra as duas origens separadas e a combinada.

## Alternativas consideradas
- **(b) Claude no navegador do dono lendo as páginas de desempenho:** proibida pelas cláusulas 18.8.1, 18.8.2 (inclusive acionada pelo próprio usuário), 18.8.3 e 18.8.4, com risco de suspensão ou cancelamento da conta paga (18.8.6) e de detecção por CAPTCHA (18.8.5) e logs (22.9). Também frágil a cada mudança de tela. Descartada.
- **(c) Claude criando cadernos na conta da TEC:** agente autônomo operando a conta; proibido pelas mesmas cláusulas 18.8.1 a 18.8.4, sanção na 18.8.6. Descartada; substituída pela receita de caderno (§ 3).
- **(d) Raspagem pelo servidor do Gabarita:** exigiria guardar credenciais de terceiros (contra a política da § 1 e o ADR-014), violaria 18.7 e 18.8, e uma conta bloqueada derrubaria a funcionalidade de todos. Descartada.
- **Pedir os dados à TEC pela LGPD** (acesso, art. 18, II e V): legítimo, mas resultado e formato incertos e sem portabilidade prometida. Fica como iniciativa opcional do dono; se vier um arquivo, avalia-se um leitor no mesmo esquema da § 2.
- **λ = 0 ou λ = 1:** com 0, o dado externo seria só informativo e o plano ignoraria a maior parte da prática do usuário; com 1, chutes certos inflariam o domínio. 0,5 é o meio-termo proposto (Q-20).

## Consequências
- Nenhum risco para a conta do usuário na TEC; a funcionalidade depende só de formulário e CSV do Gabarita.
- Atrito: o usuário digita números periodicamente. Mitigado por agregação por período (um mês numa linha basta) e pela colagem de CSV.
- Novas tabelas: `external_practice` (pessoal) e `external_subject_map` (referência), e `notes` (pessoal, ADR-017). Termos novos no glossário antes do código (prática externa, mapa de assuntos externos).
- O mapa depende de chave estável para subtópicos (a mesma pendência registrada no ADR-017).
- Fase 7 do plano, depois do painel; não bloqueia as fases 1 a 6.
- **Reavaliação:** este ADR é revisto se a TEC (1) oferecer exportação oficial ou API, ou (2) der **autorização escrita** para o uso (a cláusula 18.8.3 prevê essa autorização). A recomendação do relatório é perguntar ao suporte da TEC sobre exportação e API de parceiros, como o próprio blog da TEC orienta.
- A mesma política (§ 1) vale para qualquer outro agregador (Qconcursos, Gran etc.) que venha a ser pedido.
