import { describe, expect, it } from 'vitest';
import { parseRichText, type RichBlock } from './rich-text';

const literal = (text: string): RichBlock[] => [
  { kind: 'text', inlines: [{ kind: 'text', text }] },
];

describe('parseRichText — CA-72', () => {
  it('reads a fenced block without interpreting its content', () => {
    expect(parseRichText('Antes:\n\n```sql\nSELECT __a__, `b`\n  FROM t;\n```\n\nDepois.')).toEqual(
      [
        ...literal('Antes:'),
        { kind: 'code', text: 'SELECT __a__, `b`\n  FROM t;' },
        ...literal('Depois.'),
      ],
    );
  });

  it('reads inline code and underline', () => {
    expect(parseRichText('Use `a__b__` e marque __NÃO__.')).toEqual([
      {
        kind: 'text',
        inlines: [
          { kind: 'text', text: 'Use ' },
          { kind: 'code', text: 'a__b__' },
          { kind: 'text', text: ' e marque ' },
          { kind: 'underline', text: 'NÃO' },
          { kind: 'text', text: '.' },
        ],
      },
    ]);
  });

  it('reads a table with a separator line, ending at the first line without a bar', () => {
    const cell = (text: string) => [{ kind: 'text', text }];
    expect(parseRichText('| id | nome |\n|----|:----:|\n| 1 | Ana |\n| 2 | `x` |\nFim.')).toEqual([
      {
        kind: 'table',
        header: [cell('id'), cell('nome')],
        rows: [
          [cell('1'), cell('Ana')],
          [cell('2'), [{ kind: 'code', text: 'x' }]],
        ],
      },
      ...literal('Fim.'),
    ]);
  });
});

describe('parseRichText — table cells and line endings', () => {
  const cell = (text: string) => [{ kind: 'text', text }];

  it('keeps a bar inside code or escaped in its cell, without outer bars and with CRLF', () => {
    expect(parseRichText('comando | uso\r\n---|---\r\n`ps | grep` | a \\| b\r\nfim | ')).toEqual([
      {
        kind: 'table',
        header: [cell('comando'), cell('uso')],
        rows: [[[{ kind: 'code', text: 'ps | grep' }], cell('a | b')], [cell('fim')]],
      },
    ]);
  });
});

describe('parseRichText — CA-73', () => {
  it.each([
    'SELECT * FROM a WHERE b = 2 * 3',
    '# comentário de shell\n- item\n    recuado  com  espaços',
    'a tag <script>alert(1)</script> e **negrito**',
    'nome snake__case__x e __ solto __',
    'crase ` sem fechamento',
    '```\nbloco sem fechamento',
    'a | b\nsem separador',
    'título\n---\nsem barras',
  ])('keeps %j literal', (source) => {
    expect(parseRichText(source)).toEqual(literal(source));
  });

  it('returns nothing for blank text', () => {
    expect(parseRichText('  \n \n')).toEqual([]);
  });
});
