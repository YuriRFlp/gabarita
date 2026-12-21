# Pacote do tutor de erros

- Skill: error-tutor
- Versão da skill: 1.0.0
- Questões: 3

Explique cada questão abaixo e responda só com o JSON do formato do fim deste pacote, um item por questão.

## Questão 1

- question_id: `11111111-1111-4111-8111-111111111111`
- Banca: Banca Fictícia
- Órgão: Tribunal Fictício
- Ano: 2025
- Cargo: Analista de TI
- Formato: Múltipla escolha
- Gabarito: C
- Resposta do usuário: marcou B

### Enunciado

Qual forma normal elimina dependências parciais da chave?

### Alternativas

A) Primeira forma normal
B) Forma normal de Boyce-Codd
C) Segunda forma normal
D) Quarta forma normal

### Assuntos

- `banco_dados` — Banco de dados
  - Subtópico já classificado: Normalização
  - Subtópicos válidos (use o nome exato):
    - Normalização
    - SQL
    - Transações

## Questão 2

- question_id: `22222222-2222-4222-8222-222222222222`
- Banca: Banca Fictícia
- Órgão: Tribunal Fictício
- Ano: 2024
- Cargo: Técnico de TI
- Formato: Certo/Errado
- Gabarito: Certo
- Resposta do usuário: acertou no chute

### Texto-base

Uma política de controle de acesso fictícia.

### Enunciado

O acesso deve seguir o princípio do menor privilégio.

### Assuntos

- `seg_gestao` — Gestão de segurança
  - Subtópico já classificado: nenhum
  - Subtópicos válidos (use o nome exato):
    - Controle de acesso
    - Gestão de riscos

## Questão 3

- question_id: `33333333-3333-4333-8333-333333333333`
- Banca: Banca Fictícia
- Órgão: não informado
- Ano: não informado
- Cargo: não informado
- Formato: Múltipla escolha
- Gabarito: A
- Resposta do usuário: marcou D

### Enunciado

Segundo a norma fictícia NF 1:2010, qual é o processo de governança?

### Alternativas

A) Avaliar
B) Construir
C) Executar
D) Monitorar
E) Entregar

### Assuntos

- `governanca_ti` — Governança de TI
  - Subtópico já classificado: Frameworks
  - Subtópicos válidos (use o nome exato):
    - Frameworks

## Formato da saída

```json
{
  "schema_version": 1,
  "items": [
    {
      "question_id": "<question_id da questão>",
      "why_correct": "<por que a resposta do gabarito está correta>",
      "options": [
        { "letter": "A", "verdict": "correct | wrong", "why": "<por quê>" }
      ],
      "true_false": { "key": "C | E", "exact_point": "<o ponto exato que torna o item certo ou errado>" },
      "sources": [{ "citation": "<norma, versão, artigo ou item>", "certainty": "confirmed | uncertain" }],
      "source_unknown": false,
      "outdated_suggestion": { "reason": "<motivo>", "replaced_by": "<norma que substitui>" },
      "cards": [
        {
          "topic_id": "<id de um assunto da questão>",
          "subtopic": "<nome exato de um subtópico desse assunto>",
          "front": "<pergunta curta, até 200 caracteres>",
          "back": "<resposta curta, até 400 caracteres>",
          "citation": "<a citation de uma das fontes do item, ou null>"
        }
      ]
    }
  ]
}
```

- Múltipla escolha: `options` com todas as alternativas da questão e `true_false` null.
- Certo/Errado: `true_false` com o gabarito e `options` null.
- Sem fonte: `sources` vazio e `source_unknown` true. Nunca invente artigo.
- `outdated_suggestion` null quando a questão não parece desatualizada; quando parece, `cards` vazio.
- De 1 a 3 cartões por questão, uma ideia por cartão.
