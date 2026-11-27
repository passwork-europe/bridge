// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import { AppCard, FlowGuide } from '@/components/AppCard';
import { ArrowLeftIcon, ArrowRightIcon } from '@/components/Icons';
import { HowLink } from '@/components/HowBridgeWorks';
import { Page } from '@/components/Layout';
import { SharedList } from '@/components/SharedList';
import { useSharedCount } from '@/hooks/useShared';
import { t, useLocale } from '@/i18n';
import { offlineChatEnabled, offlineStore, type OfflineSummary } from '@/offline';
import { flowOf } from '@/services/homeKinds';

import { ChatRow, usePresent } from './ChatsPage';
import chats from './ChatsPage.module.css';
import homeStyles from '@/components/Home.module.css';
import shared from './pages.module.css';
import listStyles from '@/components/SharedList.module.css';

/**
 * Everything this device shared that is still alive: its links and its chats, each with a button that takes access back
 * (docs/specs/shared.md); under them the chats this device joined and keeps for offline. Where the app offers the list of chats, this
 * page is that list too (docs/specs/chats-list.md).
 */
export function SharedPage(): React.JSX.Element {
  const { code } = useLocale();
  const now = usePresent();
  const count = useSharedCount();
  const [kept, setKept] = useState<readonly OfflineSummary[] | null>(null);
  useEffect(() => {
    document.title = t('shared.docTitle');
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
  const live = (kept ?? []).filter((row) => row.expiresAt > now);
  const keptIds = new Set(live.map((row) => row.bridgeId));
  const joined = live.filter((row) => row.role === 'guest');
  const empty = kept !== null && count === 0 && joined.length === 0;

  return (
    <Page compact>
      <AppCard
        guide={
          <FlowGuide
            flow={flowOf(null)}
            progress={null}
            optional
            footer={
              <HowLink className={homeStyles.guideMore} testId="how-more">
                <span className={homeStyles.guideMoreTitle}>{t('homePage.whySafe')}</span>
                <span className={homeStyles.guideMoreText}>{t('homePage.howTravels')}</span>
                <span className={homeStyles.guideMoreArrow} aria-hidden="true">
                  <ArrowRightIcon size={16} />
                </span>
              </HowLink>
            }
          />
        }
        testId="shared-card"
        busy={kept === null}
        className={chats.card}
      >
        <div className={shared.panelHead}>
          <Link to="/" className={shared.backBtn} aria-label={t('homePage.back')} data-testid="back">
            <ArrowLeftIcon size={18} />
          </Link>
          <h2 className={shared.panelTitle}>{t('shared.title')}</h2>
        </div>
        <SharedList scope="all" keptIds={keptIds} />
        {joined.length > 0 ? (
          <section aria-labelledby="shared-joined">
            <h3 id="shared-joined" className={listStyles.heading}>
              {t('shared.joinedHeading')}
            </h3>
            <div className={chats.list}>
              {joined.map((row) => (
                <ChatRow key={row.bridgeId} row={{ bridgeId: row.bridgeId, role: 'guest', expiresAt: row.expiresAt, waiting: row.waiting }} now={now} kept />
              ))}
            </div>
          </section>
        ) : null}
        {empty ? (
          <div className={listStyles.empty} data-testid="shared-empty">
            <p className={listStyles.emptyTitle}>{t('shared.emptyTitle')}</p>
            <p className={listStyles.note}>{t('shared.emptyText')}</p>
          </div>
        ) : null}
      </AppCard>
    </Page>
  );
}
