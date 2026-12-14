// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from 'react';

import { CheckIcon, CopyIcon } from '@/components/Icons';
import { Page } from '@/components/Layout';
import ui from '@/components/ui.module.css';
import { t, useT } from '@/i18n';
import { copyText } from '@/lib/clipboard';
import { usePublicMeta } from '@/lib/pageMeta';
import { MarkdownView } from '@/public/MarkdownView';

import source from '../../../docs/agents.md?raw';
import { inlinePlain, parseMarkdown, type HeadingBlock } from '../../../server/src/public/markdown.ts';

import styles from './AgentsPage.module.css';

type CopyState = 'idle' | 'copied' | 'failed';

function copyLabel(state: CopyState): string {
  switch (state) {
    case 'idle':
      return t('agents.copy');
    case 'copied':
      return t('common.copied');
    case 'failed':
      return t('agents.copyFailed');
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}

/**
 * The English guide for an assistant, with the page's own language on the buttons.
 * The words of the guide are `docs/agents.md`, which is also served unchanged at `/agents.md`.
 */
export function AgentsPage(): React.JSX.Element {
  const translate = useT();
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const titleBlock = parseMarkdown(source).find((block): block is HeadingBlock => block.kind === 'heading' && block.level === 1);
  const title = titleBlock === undefined ? translate('nav.agents') : inlinePlain(titleBlock.children);
  const titleId = titleBlock === undefined ? undefined : titleBlock.id;
  usePublicMeta('/agents', translate('agents.docTitle'), translate('agents.lead'), { ogType: 'article', markdownPath: '/agents.md' });

  const copy = (): void => {
    void copyText(source).then((ok) => {
      setCopyState(ok ? 'copied' : 'failed');
    });
  };

  return (
    <Page>
      <div className={styles.wrap}>
        <h1 className={styles.title} id={titleId} lang="en" dir="ltr">
          {title}
        </h1>
        <p className={styles.lead}>{translate('agents.lead')}</p>
        <div className={styles.actions}>
          <button type="button" className={ui.btn} data-testid="agents-copy" onClick={copy}>
            {copyState === 'copied' ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
            {copyLabel(copyState)}
          </button>
          <a className={[ui.btn, ui.secondary].join(' ')} href="/agents.md" data-testid="agents-markdown">
            {translate('agents.viewMarkdown')}
          </a>
        </div>
        <article className={styles.article} lang="en" dir="ltr" data-testid="agents-article">
          <MarkdownView source={source} omitFirstHeading />
        </article>
      </div>
    </Page>
  );
}
