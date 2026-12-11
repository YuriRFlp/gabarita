/**
 * The few markups of loaded question text (SPEC-006 § 12.4, CA-72, CA-73): fenced code, inline code,
 * pipe tables and __underline__. Everything else stays literal, so this is not a Markdown parser.
 */
export type RichInline = { kind: 'text' | 'code' | 'underline'; text: string };

export type RichBlock =
  | { kind: 'text'; inlines: ReadonlyArray<RichInline> }
  | { kind: 'code'; text: string }
  | {
      kind: 'table';
      header: ReadonlyArray<ReadonlyArray<RichInline>>;
      rows: ReadonlyArray<ReadonlyArray<ReadonlyArray<RichInline>>>;
    };

const FENCE_OPEN = /^\s*```[^`]*$/;
const FENCE_CLOSE = /^\s*```\s*$/;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const INLINE_CODE = /`([^`\n]+)`/g;
// Underscores glued to letters or digits are part of a name (snake__case), not a mark.
const UNDERLINE = /(?<![\p{L}\p{N}_])__(?=[^\s_])(.+?)(?<=[^\s_])__(?![\p{L}\p{N}_])/gu;

function splitMarked(
  text: string,
  pattern: RegExp,
  kind: 'code' | 'underline',
  rest: (plain: string) => RichInline[],
): RichInline[] {
  const inlines: RichInline[] = [];
  let end = 0;
  for (const match of text.matchAll(pattern)) {
    inlines.push(...rest(text.slice(end, match.index)), { kind, text: match[1]! });
    end = match.index + match[0].length;
  }
  inlines.push(...rest(text.slice(end)));
  return inlines;
}

function plainText(text: string): RichInline[] {
  return text === '' ? [] : [{ kind: 'text', text }];
}

/** Code spans first: nothing inside code is interpreted. */
function parseInlines(text: string): RichInline[] {
  return splitMarked(text, INLINE_CODE, 'code', (plain) =>
    splitMarked(plain, UNDERLINE, 'underline', plainText),
  );
}

/** A bar inside backticks or written as \| belongs to the cell. */
const CELL = /(?:`[^`]*`|\\\||[^|])*/g;

function tableCells(line: string): RichInline[][] {
  const row = line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '');
  const cells: string[] = [];
  for (let at = 0; at <= row.length; at += cells.at(-1)!.length + 1) {
    CELL.lastIndex = at;
    cells.push(CELL.exec(row)![0]);
  }
  return cells.map((cell) => parseInlines(cell.replaceAll('\\|', '|').trim()));
}

function startsTable(lines: ReadonlyArray<string>, index: number): boolean {
  const separator = lines[index + 1];
  return (
    lines[index]!.includes('|') &&
    separator !== undefined &&
    separator.includes('|') &&
    TABLE_SEPARATOR.test(separator)
  );
}

export function parseRichText(source: string): ReadonlyArray<RichBlock> {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: RichBlock[] = [];
  let pending: string[] = [];

  // Blank lines at the ends of a text block are dropped: the blocks around give the spacing.
  function flushText(): void {
    const text = pending.join('\n').replace(/^(?:[ \t]*\n)+|(?:\n[ \t]*)+$/g, '');
    if (text.trim() !== '') blocks.push({ kind: 'text', inlines: parseInlines(text) });
    pending = [];
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    if (FENCE_OPEN.test(line)) {
      const close = lines.findIndex((next, at) => at > index && FENCE_CLOSE.test(next));
      if (close !== -1) {
        flushText();
        blocks.push({ kind: 'code', text: lines.slice(index + 1, close).join('\n') });
        index = close;
        continue;
      }
    }
    if (startsTable(lines, index)) {
      flushText();
      const header = tableCells(line);
      const rows: RichInline[][][] = [];
      index += 2;
      while (index < lines.length && lines[index]!.includes('|')) {
        rows.push(tableCells(lines[index]!));
        index += 1;
      }
      index -= 1;
      blocks.push({ kind: 'table', header, rows });
      continue;
    }
    pending.push(line);
  }
  flushText();
  return blocks;
}
