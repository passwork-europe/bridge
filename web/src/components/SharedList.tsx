// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from 'react';
import { Link } from 'react-router';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AppIcon } from '@/components/AppIcons';
import { useToast } from '@/components/Toast';
import { useShared, type SharedItem } from '@/hooks/useShared';
import { t, useLocale } from '@/i18n';
import { formatLeft } from '@/lib/format';
import { forgetOfflineCopy } from '@/offline';

import styles from './SharedList.module.css';

export type SharedScope = 'links' | 'chats';

function titleOf(item: SharedItem): string {
  return t(item.kind === 'chat' ? 'shared.chat' : item.kind === 'file' ? 'shared.file' : 'shared.password');
}

function metaOf(item: SharedItem, now: number, kept: boolean): string {
  const time = formatLeft(item.expiresAt, now);
  if (item.kind === 'chat') return t(kept ? 'shared.metaChatOffline' : 'shared.metaChat', { time });
  const views = item.viewsLeft === null ? t('shared.views', { n: item.maxViews }) : t('shared.viewsLeft', { n: item.viewsLeft });
  return t('shared.metaLink', { views, time });
}

interface RowProps {
  readonly item: SharedItem;
  readonly now: number;
  /** Chats only: a copy of this chat is kept on the device, so the row opens it. */
  readonly kept: boolean;
  readonly onAction: (item: SharedItem) => void;
}

function Row({ item, now, kept, onAction }: RowProps): React.JSX.Element {
  const chat = item.kind === 'chat';
  const inner = (
    <>
      <AppIcon kind={chat ? 'chat' : item.kind} className={styles.icon} />
      <span className={styles.body}>
        <span className={styles.title}>{titleOf(item)}</span>
        <span className={styles.meta}>{metaOf(item, now, kept)}</span>
      </span>
    </>
  );
  return (
    <div className={styles.row} data-testid={chat ? 'shared-chat' : 'shared-link'}>
      {kept ? (
        <Link to={`/b/${item.bridgeId}`} className={styles.main}>
          {inner}
        </Link>
      ) : (
        <div className={styles.main}>{inner}</div>
      )}
      <button
        type="button"
        className={styles.action}
        aria-label={t(chat ? 'shared.endAria' : 'shared.revokeAria', { what: titleOf(item) })}
        data-testid={chat ? 'shared-end' : 'shared-revoke'}
        data-haptic
        onClick={() => {
          onAction(item);
        }}
      >
        {t(chat ? 'shared.end' : 'shared.revoke')}
      </button>
    </div>
  );
}

interface Props {
  /** Which rows: the links, the chats, or both under their own headings (the Shared page). */
  readonly scope: SharedScope | 'all';
  /** Chats this device keeps a copy of (they open from their row); by id. */
  readonly keptIds?: ReadonlySet<string>;
  /** With no rows: nothing at all (a tool's own screen), or the friendly empty state (the Shared page). */
  readonly empty?: 'hide' | 'show';
}

/**
 * The links this device made that still work, and its open chats, each with the button that takes access back (docs/specs/shared.md).
 * It sits under the Password tool (links), under the Chat tool (chats) and on the Shared page (both).
 */
export function SharedList({ scope, keptIds, empty = 'hide' }: Props): React.JSX.Element | null {
  useLocale();
  const toast = useToast();
  const { items, now, revoke } = useShared();
  const [asking, setAsking] = useState<SharedItem | null>(null);
  const [busy, setBusy] = useState(false);

  const links = items.filter((item) => item.kind !== 'chat');
  const chats = items.filter((item) => item.kind === 'chat');
  const showLinks = scope !== 'chats' && links.length > 0;
  const showChats = scope !== 'links' && chats.length > 0;
  const all = scope === 'all';

  const confirm = (): void => {
    if (asking === null) return;
    const item = asking;
    setBusy(true);
    revoke(item).then(
      () => {
        if (item.kind === 'chat') void forgetOfflineCopy(item.bridgeId);
        toast.notify(t(item.kind === 'chat' ? 'shared.ended' : 'shared.revoked'));
        setBusy(false);
        setAsking(null);
      },
      () => {
        toast.error(t(item.kind === 'chat' ? 'shared.endFailed' : 'shared.revokeFailed'));
        setBusy(false);
        setAsking(null);
      },
    );
  };

  const dialog = (
    <ConfirmDialog
      open={asking !== null}
      title={t(asking?.kind === 'chat' ? 'shared.endTitle' : 'shared.revokeTitle')}
      text={t(asking?.kind === 'chat' ? 'shared.endText' : 'shared.revokeText')}
      confirmLabel={t(asking?.kind === 'chat' ? 'shared.endConfirm' : 'shared.revokeConfirm')}
      danger
      busy={busy}
      onConfirm={confirm}
      onCancel={() => {
        if (!busy) setAsking(null);
      }}
    />
  );

  if (!showLinks && !showChats) {
    if (empty === 'hide') return null;
    return (
      <div className={styles.empty} data-testid="shared-empty">
        <p className={styles.emptyTitle}>{t('shared.emptyTitle')}</p>
        <p className={styles.note}>{t('shared.emptyText')}</p>
      </div>
    );
  }
  return (
    <div data-testid="shared-list">
      {showLinks ? (
        <section aria-labelledby="shared-links">
          <h3 id="shared-links" className={styles.heading}>
            {t(all ? 'shared.linksTitle' : 'shared.linksHeading')}
          </h3>
          <div className={styles.list}>
            {links.map((item) => (
              <Row key={item.bridgeId} item={item} now={now} kept={false} onAction={setAsking} />
            ))}
          </div>
          <p className={styles.note}>{t('shared.note')}</p>
        </section>
      ) : null}
      {showChats ? (
        <section aria-labelledby="shared-chats">
          <h3 id="shared-chats" className={styles.heading}>
            {t(all ? 'shared.chatsTitle' : 'shared.chatsHeading')}
          </h3>
          <div className={styles.list}>
            {chats.map((item) => (
              <Row key={item.bridgeId} item={item} now={now} kept={keptIds?.has(item.bridgeId) === true} onAction={setAsking} />
            ))}
          </div>
        </section>
      ) : null}
      {dialog}
    </div>
  );
}
