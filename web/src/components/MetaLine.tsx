// SPDX-License-Identifier: AGPL-3.0-only
import type { BridgeView } from '@/api/types';
import { tr, useT } from '@/i18n';
import { formatCountdown } from '@/lib/format';

import { Digits } from './Digits';
import styles from './MetaLine.module.css';

/** The compact status line of an open bridge: countdown, views and the live indicator. */
export function MetaLine({ view, online, now }: { readonly view: BridgeView; readonly online: boolean; readonly now: number }): React.JSX.Element {
  const t = useT();
  const countdown = formatCountdown(view.expiresAt, now);
  return (
    <div className={styles.metaLine}>
      <span>
        {/* the tag holds the countdown alone, in every language (test/digits.test.tsx) */}
        {tr(
          'common.expiresInCountdown',
          {
            strong: () => (
              <strong data-testid="countdown">
                <Digits text={countdown} />
              </strong>
            ),
          },
          { countdown },
        )}
      </span>
      <span className={styles.metaSep} aria-hidden="true" />
      <span>
        {t('common.views')}{' '}
        <strong data-testid="views">
          {view.views}/{view.maxViews}
        </strong>
      </span>
      <span className={styles.metaSep} aria-hidden="true" />
      <span className={[styles.online, online ? '' : styles.offline].join(' ')}>
        <i />
        {online ? t('metaLine.live') : t('metaLine.reconnecting')}
      </span>
    </div>
  );
}
