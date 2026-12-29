# 05 — Identidade visual e design system

Referência completa e navegável (tokens, componentes com prévia ao vivo, logos): design system "Gabarita" publicado no Claude.
Cópias versionadas no repositório:

| Caminho | Conteúdo |
|---|---|
| `public/brand/` | Logo, símbolo e ícone do app (SVG e PNG 512) |
| `design/tokens.json` | Tokens: cores (temas claro e escuro), tipografia (inclui `eyebrow`), espaços, raios, foco |
| `design/components.css` | Classes dos componentes (prefixo `gb-`) |

## Conceito

A folha de respostas: papel branco, grade rosada, caneta azul e a bolha preenchida. A bolha é o elemento-assinatura (símbolo, alternativas, medidor de domínio).

## Decisões principais

| Tema | Escolha |
|---|---|
| Cor da marca | `ink` #22309a (claro) / #9aa8ff (escuro), a caneta esferográfica azul |
| Destaques | `highlighter` #ffe36e, só para trechos de resumo e revisão vencida |
| Acerto e erro | Verde-escuro e laranja, diferentes em claridade, sempre com ícone e texto |
| Títulos | Schibsted Grotesk 700/800 |
| Texto | Atkinson Hyperlegible, 17/27px |
| Código | JetBrains Mono, só em trechos de código |
| Ícones | Lucide, traço 2px |
| Temas | Claro e escuro, ambos com contraste AA verificado |

## Direção visual: "Folha de prova"

Decidida no [ADR-010](adr/ADR-010-direcao-visual-folha-de-prova.md) (SPEC-004): a interface é a própria folha óptica da prova. Vale para todas as telas.

- **Plana:** sem sombras; seções separadas por réguas de 1 a 2 px na cor `rule`; cantos quase retos. A bolha é a única forma redonda e continua a assinatura.
- **Casca:** barra lateral fixa de 280 px a partir de 1024 px; abaixo disso, barra superior com o botão "Menu". Cada item tem um ícone Lucide (traço 2 px; "Revisão" usa `Layers`), visível em todas as larguras, e não tem número ([ADR-012](adr/ADR-012-barra-lateral-com-icones-e-tema-so-em-configuracoes.md)). O item atual mantém o ícone e é indicado só pelo fundo `ink` cheio, com texto e ícone `on-ink` (3:1 contra o fundo da barra) e `aria-current="page"`; no foco, um intervalo de 2 px em `paper` antecede o anel. Em alto contraste (`forced-colors`) vale `Highlight`/`HighlightText`. O rodapé tem "Configurações" e "Sair"; o tema só se escolhe em Configurações > Aparência.
- **Cabeçalho de página:** `h1` em Schibsted Grotesk 800 e régua grossa abaixo; resumo ou metadados à direita. Sem sobretítulo e sem `hgroup` ([ADR-013](adr/ADR-013-cabecalho-de-pagina-sem-sobretitulo.md)).
- **Login:** a partir de 1024 px, duas colunas (painel de marca e formulário). O painel traz a promessa "Estude o que cai. Lembre no dia da prova." e, só no desktop, a linha de marca (`gb-eyebrow`), as marcas de sincronismo e três linhas da folha com as prioridades do produto. No celular, o painel vira uma faixa curta com o logo e a promessa.
- **Ornamentos contidos:** a textura de grade (`gb-sheet-texture`) e as marcas de sincronismo (`gb-timing-marks`, sempre `aria-hidden`) só aparecem no login, na barra lateral e nos estados vazios; nunca atrás de texto corrido ou de tabelas.
- **Números:** prioridades, contagens e numeração usam `font-variant-numeric: tabular-nums`.

### Tokens novos ou alterados

| Token | Mudança |
|---|---|
| `rule` (cor) | Novo. Igual a `graphite` nos dois temas; réguas fortes, borda da barra lateral e marcas de sincronismo |
| `eyebrow` (tipografia) | Novo. 13/18, peso 700, caixa alta, espaçamento 0,08em, `graphite-soft` |
| `space-5`, `space-10`, `space-12` | Novos: 20, 40 e 48 px |
| `radius-sm` / `radius-md` / `radius-lg` | De 6/10/16 px para 2/4/6 px |
| `graphite-soft`, `ink-light`, `grid-light` | Mesmos valores; o texto de uso passou a citar rótulos curtos, cabeçalhos de coluna e a textura de grade |

Os pares de cor da direção (item atual da barra e seu anel de foco, rótulo curto, régua, bolhas, filtro atual, aviso informativo, etiqueta de fase, painel do login sobre a textura) têm teste de contraste nos dois temas em `tests/design/contrast.test.ts`. Com o banco de questões (SPEC-006) entraram os pares da alternativa selecionada, certa e errada (borda medida contra o fundo da página), da célula de lacuna e do código dentro da questão.

## Componentes

| Componente | Classes (`design/components.css`) | No código |
|---|---|---|
| Button | `gb-button`, `gb-button--primary/secondary/text` | `shared/ui/Button.tsx` |
| Field | `gb-field`, `gb-field__label`, `gb-field__input`, `gb-field__hint`, `gb-field__error`, `gb-field__control`, `gb-field__suffix` | `shared/ui/Field.tsx` (`suffix` opcional, ex.: "%"; `hint` opcional, lida como descrição do campo) |
| SelectField | `gb-field`, `gb-field__select` | `shared/ui/SelectField.tsx` (`<select>` nativo com rótulo e erro) |
| CheckboxField | `gb-checkbox`, `__label`, `__input`, `__text`, `__hint` | `shared/ui/CheckboxField.tsx` (alvo de 44 px, explicação opcional) |
| PageSection | `gb-page-section`, `__header`, `__title`, `__description`, `__body`, `__block-title` | `shared/ui/PageSection.tsx` (`h2` + descrição; seções separadas por régua) |
| Tabela de pesos | `gb-weight-table`, `__exam`, `__default`, `__input`, `__total`, `__status` (`--ok`/`--off`) | `modules/topics/components` (SPEC-005) |
| Notice (erro, sucesso e informação, todos com botão de fechar por padrão; `dismissible={false}` só com motivo real; a folga acima e abaixo é do próprio `gb-notice`, a tela não a acrescenta) | `gb-notice`, `gb-notice--error/success/info`, `gb-notice__close` | `shared/ui/Notice.tsx`, `NoticeFrame.tsx` |
| DismissibleNotice (usado pelo Notice, para os três tipos de aviso: erro, sucesso e informação; não use direto) | `gb-notice--error/success/info`, `gb-notice__close` | `shared/ui/DismissibleNotice.tsx` |
| Shell e navegação | `gb-shell` e elementos (`__skip`, `__rail`, `__timing-marks`, `__logo`, `__menu-button`, `__menu`, `__menu--open`, `__list`, `__link`, `__secondary`, `__secondary-link`, `__actions`, `__content`; item atual por `aria-current="page"`) | `shared/ui/Shell.tsx` |
| Grupo segmentado (alternador de tema, só em Configurações > Aparência) | `gb-segmented`, `gb-segmented__option` | `modules/settings/components/ThemeToggle.tsx` |
| Bubble | `gb-bubble`, `gb-bubble--filled/half/small` | `shared/ui/Bubble.tsx` (`fill`: `empty`, `half`, `filled`) |
| MasteryMeter | `gb-mastery`, `gb-mastery__bubbles` | `shared/ui/MasteryMeter.tsx` (5 bolhas; "Sem respostas" quando o valor é nulo) |
| Tag | `gb-tag`, `gb-tag--new/overdue/phase` | `shared/ui/Tag.tsx` |
| HeaderHint (dica no título da coluna: hover e foco, Esc fecha) | `gb-header-hint`, `gb-header-hint--end` | `shared/ui/HeaderHint.tsx` |
| ActionHint (dica num botão bloqueado com `aria-disabled`: hover e foco, Esc fecha; texto de ajuda `gb-form__help` sem hover) | `gb-action-hint`, `gb-form__help` (usa `gb-header-hint`) | `shared/ui/ActionHint.tsx` |
| EmptyState | `gb-empty-state`, `__title`, `__body` | `shared/ui/EmptyState.tsx` (bolha vazia, título, explicação e ação opcionais) |
| PriorityValue | `gb-priority`, `__bar`, `__fill` | `shared/ui/PriorityValue.tsx` (número com 2 casas e barra decorativa) |
| FilterGroup | `gb-filter-group`, `gb-filter-group__label` (opções em `gb-segmented`) | `shared/ui/FilterGroup.tsx` (opções são links; `aria-current` na atual) |
| Cabeçalho de página | `gb-page-header` (`__title`, `__meta`); `gb-eyebrow` avulso (rótulo curto) | Usado nas telas de `topics`, em Configurações e no formulário do login (só `h1` e régua) |
| Login | `gb-login` (`__panel`, `__promise`, `__sheet-rows`, `__row-number`, `__row-bubbles`, `__form`) | `src/app/(public)/login/page.tsx` |
| Matriz de incidência | `gb-matrix-block`, `gb-matrix-legend`, `gb-matrix` e elementos | `modules/topics/components/IncidenceMatrix.tsx` |
| Lista e detalhe do assunto | `gb-topic-map`, `gb-topic-filters`, `gb-topic-list`, `gb-topic-detail__*`, `gb-subtopics`, `gb-contributions`, `gb-detail-mastery`, `gb-back-link` | `modules/topics/components/` |
| Catálogo de tribunais | `gb-catalog`, `gb-catalog-filters`, `gb-court-card`, `gb-court-facts`, `gb-catalog-exam`, `gb-position-table` (vira lista de rótulo e valor abaixo de 768 px), `gb-external-link` | `modules/catalog/components/` |
| Option (alternativa: rádio nativo com o rótulo inteiro clicável e o anel de foco nele; modo de correção estático, com ícone e texto) | `gb-option`, `gb-option__letter` (bolha), `__text`, `__status`, `gb-option--selected/static/correct/wrong` | `shared/ui/Option.tsx` (`mode="review"` para a correção; alternativas de uma questão num `fieldset` com `legend`) |
| TextareaField (campo de texto longo, com fonte de código e contador opcionais) | `gb-field`, `gb-field__input`, `gb-field__textarea`, `gb-field__textarea--code`, `gb-field__counter` | `shared/ui/TextareaField.tsx` (o contador usa `CountedTextarea.tsx`) |
| CopyButton (copia um texto e anuncia o resultado; sem JavaScript não aparece, então o texto fica também num campo selecionável) | `gb-copy-button`, `__status` (`--copied`, `--failed`) | `shared/ui/CopyButton.tsx` |
| ConfidencePicker (rádios "Chute", "Dúvida", "Certeza"; a marcada tem fundo `ink` e ícone de check) | `gb-confidence`, `__legend`, `__option`, `__hint`, `gb-confidence--invalid` (usa `gb-segmented`) | `shared/ui/ConfidencePicker.tsx` |
| Ações de estado vazio (várias saídas, empilhadas no celular) | `gb-empty-state__actions` | Passadas em `action` do `EmptyState` |
| Folha da questão | `gb-question-sheet`, `__origin`, `__origin-text`, `__support`, `__stem`, `__legend`, `__options` | `modules/questions/components/` (SPEC-006) |
| Correção da questão | `gb-answer-feedback`, `__status` (`--correct`, `--wrong`; sem modificador para "Em branco"), `__detail`, `__key`, `__commentary`, `__title`, `__origin` | `modules/questions/components/` (SPEC-006) |
| Filtros da prática (`<details>` recolhido abaixo de 1024 px) | `gb-practice-filters`, `__current`, `__chevron`, `__body`, `__legend`, `__boards`, `__note` | `modules/questions/components/` (SPEC-006) |
| Texto da questão com código e tabela (SPEC-006 § 12.4) | `gb-rich__text`, `__block`, `__table`, `__wrapped` (dentro de alternativa: quebra a linha, sem rolagem nem foco) | `modules/questions/components/RichText.tsx` |
| Página da prática e escolha do assunto | `gb-practice`, `gb-practice-hint`, `gb-practice-topics` | `modules/questions/components/PracticeView.tsx` |
| Resumo de volume de questões | `gb-volume`, `__window` | `modules/questions/components/VolumeSummary.tsx` (SPEC-006) |
| Lista de resultados externos (região com rolagem própria) | `gb-external-list`, `__table` | `modules/questions/components/ExternalResultList.tsx` (SPEC-006) |
| Provas carregadas, detalhe da prova (SPEC-006) | `gb-papers`, `__table`, `gb-paper-facts`, `gb-paper-questions` (`__mark`), `gb-practice-subtitle` | `modules/questions/components/PaperList.tsx`, `PaperDetailView.tsx` |
| Cobertura e lacunas (lacuna com marca-texto, número em negrito e texto "abaixo da meta" para leitor de tela; a região rola sozinha, com a coluna do assunto fixa, e precisa de `tabindex="0"`, `role="region"` e rótulo) | `gb-coverage`, `__table`, `__extra`, `__cell--gap`, `gb-coverage-gaps`, `__item`, `__actions` | `modules/questions/components/` (SPEC-006) |
| Notas da revisão (quatro botões com o próximo intervalo; 2 × 2 abaixo de 1024 px; só "Errei" tem tom, com ícone) | `gb-rating`, `__form`, `__button`, `__button--again`, `__interval` | `modules/review/components/ReviewRatingForm.tsx` (SPEC-023) |
| Tela de revisão | `gb-review`, `__counts`, `__status`, `__current`, `__tags`, `__title`, `__back`, `__text` | `modules/review/components/` (SPEC-023) |
| Passos da importação (o atual com `aria-current="step"`) | `gb-import-steps` | `modules/questions/components/` (SPEC-006) |
| ConfirmDialog (confirmação de uma ação com perda: `<dialog>` nativo aberto por `showModal()`, que prende o foco e deixa a página atrás inerte; título em `h2` por `aria-labelledby` e texto por `aria-describedby`; foco inicial em "Cancelar" (`primary`), a ação com perda em `secondary` com o texto que diz a consequência, já que não há variante de perigo; Esc cancela; quem abre devolve o foco ao fechar; vai para o `document.body` por portal, para não ficar preso num contêiner escondido como o menu do celular; véu da cor do papel, sem sombra; botões empilhados abaixo de 480 px, "Cancelar" primeiro) | `gb-dialog`, `__title`, `__description`, `__actions` | `shared/ui/ConfirmDialog.tsx` (SPEC-021, Emenda 1) |

`Bubble`, `MasteryMeter`, `Tag`, `EmptyState`, `PriorityValue`, `FilterGroup` e o estado `info` do Notice entraram com a SPEC-004. Os nomes de tokens e classes seguem o glossário (`docs/08-glossario.md`). Novos componentes do MVP seguem os mesmos tokens e entram em `design/` antes de irem para o código.

## Como usar no código

- `npm run tokens` gera `src/shared/ui/styles/tokens.css` a partir de `design/tokens.json`; um teste falha se o arquivo versionado estiver desatualizado.
- Tema: sem atributo no `<html>`, segue o `prefers-color-scheme`; `data-theme="dark"` ou `data-theme="light"` força um tema. A preferência (Sistema, Claro, Escuro) fica salva em `settings.theme`, sincronizada entre aparelhos, com cópia em cookie para o servidor já entregar a página no tema certo.
- Fontes: auto-hospedadas por `next/font/google` (`src/shared/ui/fonts.ts`), sem requisição ao Google no navegador. Elas preenchem `--font-face-display`, `--font-face-text` e `--font-face-code`, que o `tokens.css` usa como primeira opção de `--font-*`, mantendo a pilha de fallback dos tokens.
