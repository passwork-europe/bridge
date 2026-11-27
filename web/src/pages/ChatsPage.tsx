// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import { AppCard } from '@/components/AppCard';
import { AppIcon } from '@/components/AppIcons';
import { Digits } from '@/components/Digits';
import { ArrowLeftIcon, ChevronRightIcon } from '@/components/Icons';
import { Page } from '@/components/Layout';
import { t, useLocale } from '@/i18n';
import { madeChats } from '@/lib/chatList';
import { formatCountdown } from '@/lib/format';
import { offlineChatEnabled, offlineStore, type OfflineSummary } from '@/offline';

import styles from './ChatsPage.module.css';
import shared from './pages.module.css';

/** What a row shows: the chat's end, who made it, how many words wait to be sent. */
export interface Row {
  readonly bridgeId: string;
  readonly role: 'owner' | 'guest';
  readonly expiresAt: number;
  readonly waiting: number;
}

export function usePresent(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  return now;
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  useEffect(() => {
    const on = (): void => {
      setOnline(true);
    };
    const off = (): void => {
      setOnline(false);
    };
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export function ChatRow({ row, now, kept }: { readonly row: Row; readonly now: number; readonly kept: boolean }): React.JSX.Element {
  const body = (
    <>
      <AppIcon kind="chat" className={styles.rowIcon} />
      <span className={styles.rowBody}>
        <span className={styles.rowTitle}>
          {t('homeTiles.chatTitle')}
          {kept ? <span className={styles.badge}>{t('chats.offline')}</span> : null}
        </span>
        <span className={styles.rowText}>
          {row.waiting > 0 ? t('offlineCopy.waiting', { n: row.waiting }) : kept ? t(row.role === 'owner' ? 'chats.byYou' : 'chats.joined') : t('chats.fromLink')}
        </span>
      </span>
      <span className={styles.rowLeft}>
        <Digits text={t('chats.left', { countdown: formatCountdown(new Date(row.expiresAt).toISOString(), now) })} />
      </span>
      {kept ? <ChevronRightIcon size={18} className={styles.rowChevron} /> : null}
    </>
  );
  return kept ? (
    <Link to={`/b/${row.bridgeId}`} className={styles.row} data-testid="chat-row-kept">
      {body}
    </Link>
  ) : (
    <div className={styles.row} data-dim="" data-testid="chat-row-link">
      {body}
    </div>
  );
}

/**
 * The chats on this device (docs/specs/chats-list.md): those kept for offline, which open from here, and those this device made
 * whose key is only in their link, which are listed and wait for it. No tab leads here: the page opens by its address, `/chats`; the bar's tab is Shared (docs/specs/shared.md).
 */
export function ChatsPage(): React.JSX.Element {
  const { code } = useLocale();
  const now = usePresent();
  const online = useOnline();
  const [kept, setKept] = useState<readonly OfflineSummary[] | null>(null);
  useEffect(() => {
    document.title = t('chats.docTitle');
  }, [code]);
  useEffect(() => {
    let alive = true;
    const load = offlineChatEnabled() ? offlineStore().list().catch(() => [] as readonly OfflineSummary[]) : Promise.resolve([] as readonly OfflineSummary[]);
    void load.then((found) => {
      if (alive) setKept(found);
    });
    return () => {
      alive = false;
    };
  }, []);

  const liveKept = (kept ?? []).filter((row) => row.expiresAt > now);
  const keptIds = new Set(liveKept.map((row) => row.bridgeId));
  const needLink: readonly Row[] = madeChats(now)
    .filter((chat) => !keptIds.has(chat.bridgeId))
    .map((chat) => ({ bridgeId: chat.bridgeId, role: 'owner', expiresAt: chat.expiresAt, waiting: 0 }));
  const empty = kept !== null && liveKept.length === 0 && needLink.length === 0;

  return (
    <Page compact>
      <AppCard testId="chats-card" busy={kept === null} className={styles.card}>
        <div className={shared.panelHead}>
          <Link to="/" className={shared.backBtn} aria-label={t('homePage.back')} data-testid="back">
            <ArrowLeftIcon size={18} />
          </Link>
          <h2 className={shared.panelTitle}>{t('chats.title')}</h2>
        </div>
        {online ? null : (
          <p className={styles.offlineNote} role="status" data-testid="chats-offline">
            {t('chats.noConnection')}
          </p>
        )}
        {liveKept.length > 0 ? (
          <section aria-labelledby="chats-kept">
            <h3 id="chats-kept" className={styles.sectionTitle}>
              {t('chats.keptTitle')}
            </h3>
            <div className={styles.list}>
              {liveKept.map((row) => (
                <ChatRow key={row.bridgeId} row={row} now={now} kept />
              ))}
            </div>
          </section>
        ) : null}
        {needLink.length > 0 && online ? (
          <section aria-labelledby="chats-link">
            <h3 id="chats-link" className={styles.sectionTitle}>
              {t('chats.linkTitle')}
            </h3>
            <div className={styles.list}>
              {needLink.map((row) => (
                <ChatRow key={row.bridgeId} row={row} now={now} kept={false} />
              ))}
            </div>
            <p className={styles.note}>{t('chats.linkNote')}</p>
          </section>
        ) : null}
        {empty ? (
          <div className={styles.empty} data-testid="chats-empty">
            <p className={styles.emptyTitle}>{t('chats.emptyTitle')}</p>
            <p className={styles.note}>{t('chats.emptyText')}</p>
          </div>
        ) : null}
      </AppCard>
    </Page>
  );
}
