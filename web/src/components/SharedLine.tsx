// SPDX-License-Identifier: AGPL-3.0-only
import { Link } from 'react-router';

import { useSharedCount } from '@/hooks/useShared';
import { t, useLocale } from '@/i18n';
import { isEmbedded } from '@/lib/embed';

import styles from './SharedList.module.css';

/**
 * “Shared · 4”: a quiet line of text at the foot of the first screen, beside “Have a code?”, shown only when this device has made
 * a link or a chat that is still alive (docs/specs/shared.md, SHARED-LINE-*). The iPhone app's own bar has the Shared tab instead, so the
 * style sheet hides the line there (not in the framed app, whose rail has no room for a seventh button).
 */
export function SharedLine(): React.JSX.Element | null {
  useLocale();
  const count = useSharedCount();
  if (count === 0 || isEmbedded()) return null;
  return (
    <Link to="/shared" className={styles.line} data-testid="shared-line">
      {t('shared.line', { n: count })}
      <span aria-hidden="true">›</span>
    </Link>
  );
}
