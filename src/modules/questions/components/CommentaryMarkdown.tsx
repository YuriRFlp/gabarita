import ReactMarkdown from 'react-markdown';

/** Commentary only: Markdown without raw HTML (no rehype-raw), with links and images dropped. */
export function CommentaryMarkdown({ source }: { source: string }) {
  return (
    <ReactMarkdown disallowedElements={['a', 'img']} unwrapDisallowed>
      {source}
    </ReactMarkdown>
  );
}
