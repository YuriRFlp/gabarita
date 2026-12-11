import type { ReactNode } from 'react';
import { parseRichText, type RichBlock, type RichInline } from '../domain';

function inlines(parts: ReadonlyArray<RichInline>): ReactNode {
  return parts.map((part, index) => {
    if (part.kind === 'code') return <code key={index}>{part.text}</code>;
    if (part.kind === 'underline') return <u key={index}>{part.text}</u>;
    return part.text;
  });
}

function Table({ block }: { block: Extract<RichBlock, { kind: 'table' }> }) {
  return (
    <table className="gb-rich__table">
      <thead>
        <tr>
          {block.header.map((cell, column) => (
            <th key={column} scope="col">
              {inlines(cell)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {block.rows.map((row, line) => (
          <tr key={line}>
            {row.map((cell, column) => (
              <td key={column}>{inlines(cell)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Question text with only the markups of CA-72; no HTML of the content is interpreted. Inside an
 * option (a label) blocks wrap instead of scrolling and take no focus, so Tab keeps the order of
 * the form (CA-51).
 */
export function RichText({ source, inOption = false }: { source: string; inOption?: boolean }) {
  return parseRichText(source).map((block, index) => {
    if (block.kind === 'text') {
      return (
        <span key={index} className="gb-rich__text">
          {inlines(block.inlines)}
        </span>
      );
    }
    const region = (label: string) =>
      inOption ? {} : { role: 'region', 'aria-label': label, tabIndex: 0 };
    if (block.kind === 'code') {
      return inOption ? (
        <code key={index} className="gb-rich__block gb-rich__wrapped">
          {block.text}
        </code>
      ) : (
        <pre key={index} className="gb-rich__block" {...region('Bloco de código')}>
          <code>{block.text}</code>
        </pre>
      );
    }
    return (
      <span key={index} className="gb-rich__block" {...region('Tabela')}>
        <Table block={block} />
      </span>
    );
  });
}
