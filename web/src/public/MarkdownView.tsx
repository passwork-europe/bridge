// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from 'react';

import { parseMarkdown, type Block, type Inline } from '../../../server/src/public/markdown.ts';

export { parseMarkdown };

function InlineView({ nodes }: { readonly nodes: readonly Inline[] }): React.JSX.Element {
  return (
    <>
      {nodes.map((node, index) => {
        const key = String(index);
        switch (node.kind) {
          case 'text':
            return <span key={key}>{node.text}</span>;
          case 'code':
            return <code key={key}>{node.text}</code>;
          case 'strong':
            return (
              <strong key={key}>
                <InlineView nodes={node.children} />
              </strong>
            );
          case 'em':
            return (
              <em key={key}>
                <InlineView nodes={node.children} />
              </em>
            );
          case 'link':
            return (
              <a key={key} href={node.href}>
                <InlineView nodes={node.children} />
              </a>
            );
          default: {
            const exhaustive: never = node;
            return exhaustive;
          }
        }
      })}
    </>
  );
}

function Heading({ level, id, children }: { readonly level: 1 | 2 | 3; readonly id: string; readonly children: ReactNode }): React.JSX.Element {
  switch (level) {
    case 1:
      return <h1 id={id}>{children}</h1>;
    case 2:
      return <h2 id={id}>{children}</h2>;
    case 3:
      return <h3 id={id}>{children}</h3>;
    default: {
      const exhaustive: never = level;
      return exhaustive;
    }
  }
}

/** The guide, as elements. The Markdown is not written into the page as HTML. */
export function MarkdownView({ source, omitFirstHeading = false }: { readonly source: string; readonly omitFirstHeading?: boolean }): React.JSX.Element {
  const blocks: readonly Block[] = parseMarkdown(source);
  const skip = omitFirstHeading ? blocks.findIndex((block) => block.kind === 'heading' && block.level === 1) : -1;
  return (
    <>
      {blocks.map((block, index) => {
        if (index === skip) return null;
        const key = String(index);
        switch (block.kind) {
          case 'heading':
            return (
              <Heading key={key} level={block.level} id={block.id}>
                <InlineView nodes={block.children} />
              </Heading>
            );
          case 'paragraph':
            return (
              <p key={key}>
                <InlineView nodes={block.children} />
              </p>
            );
          case 'list': {
            const items = block.items.map((item, itemIndex) => (
              <li key={String(itemIndex)}>
                <InlineView nodes={item} />
              </li>
            ));
            return block.ordered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>;
          }
          case 'code':
            return (
              <pre key={key}>
                <code>{block.text}</code>
              </pre>
            );
          default: {
            const exhaustive: never = block;
            return exhaustive;
          }
        }
      })}
    </>
  );
}
