// SPDX-License-Identifier: AGPL-3.0-only
import { PublicLink } from '@/components/PublicLink';

import { ArrowRightIcon } from '@/components/Icons';
import { Page } from '@/components/Layout';
import ui from '@/components/ui.module.css';
import { t, useLocale, type MessageKey } from '@/i18n';
import { usePublicMeta } from '@/lib/pageMeta';

import styles from './ResponsibleUsePage.module.css';

/** Where a question goes: the same address as a security or abuse report (docs/SECURITY.md). */
const CONTACT_ADDRESS = 'support@passwork.pro';
/** The day the text was last changed; change it with the text. */
const UPDATED = '2026-12-16';

interface Section {
  readonly id: string;
  readonly title: MessageKey;
  readonly paragraphs: readonly MessageKey[];
  readonly items?: readonly MessageKey[];
}

const SECTIONS: readonly Section[] = [
  { id: 'who', title: 'privacy.whoTitle', paragraphs: ['privacy.whoP1'] },
  { id: 'collect', title: 'privacy.collectTitle', paragraphs: ['privacy.collectP1', 'privacy.collectP2'] },
  { id: 'sent', title: 'privacy.sentTitle', paragraphs: ['privacy.sentP1', 'privacy.sentP2'] },
  { id: 'server', title: 'privacy.serverTitle', paragraphs: ['privacy.serverP1'], items: ['privacy.serverI1', 'privacy.serverI2', 'privacy.serverI3'] },
  { id: 'others', title: 'privacy.othersTitle', paragraphs: ['privacy.othersP1'], items: ['privacy.othersI1', 'privacy.othersI2', 'privacy.othersI3'] },
  { id: 'basis', title: 'privacy.basisTitle', paragraphs: ['privacy.basisP1'] },
  { id: 'keep', title: 'privacy.keepTitle', paragraphs: ['privacy.keepP1'] },
  { id: 'device', title: 'privacy.deviceTitle', paragraphs: ['privacy.deviceP1'] },
  { id: 'permissions', title: 'privacy.permissionsTitle', paragraphs: ['privacy.permissionsP1'] },
  { id: 'own-server', title: 'privacy.ownServerTitle', paragraphs: ['privacy.ownServerP1'] },
  { id: 'children', title: 'privacy.childrenTitle', paragraphs: ['privacy.childrenP1'] },
  { id: 'rights', title: 'privacy.rightsTitle', paragraphs: ['privacy.rightsP1'] },
  { id: 'contact', title: 'privacy.contactTitle', paragraphs: ['privacy.contactP1', 'privacy.contactP2'] },
];

/**
 * The privacy policy: who is responsible, what Bridge does not collect, what happens to what is sent, what the server sees, who else
 * receives data, why and how long, rights, what the apps ask for. The same text, in English, is `docs/legal/privacy.md`; a change to one is a change to the other. It is the address
 * the App Store listing gives as the privacy policy.
 */
export function PrivacyPage(): React.JSX.Element {
  const { code: language } = useLocale();
  usePublicMeta('/privacy', t('privacy.docTitle'), t('privacy.lead'), { ogType: 'article' });
  const updated = new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${UPDATED}T00:00:00Z`));

  return (
    <Page>
      <section className={styles.hero}>
        <p className={styles.eyebrow}>{t('privacy.eyebrow')}</p>
        <h1 className={styles.title}>{t('privacy.title')}</h1>
        <p className={styles.lead}>{t('privacy.lead')}</p>
        <div className={styles.actions}>
          <PublicLink to="/" className={[ui.btn, ui.secondary].filter((name) => name !== undefined).join(' ')}>
            {t('responsible.back')}
            <ArrowRightIcon size={16} />
          </PublicLink>
        </div>
      </section>

      {SECTIONS.map((section) => (
        <section key={section.id} className={styles.section} aria-labelledby={`${section.id}-title`}>
          <h2 id={`${section.id}-title`} className={styles.sectionTitle}>
            {t(section.title)}
          </h2>
          <div className={styles.prose}>
            {section.paragraphs.map((key) => (
              <p key={key}>{t(key, { address: CONTACT_ADDRESS })}</p>
            ))}
            {section.items ? (
              <ul className={styles.list}>
                {section.items.map((key) => (
                  <li key={key}>{t(key)}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </section>
      ))}

      <p className={styles.updated} data-testid="privacy-updated">
        {t('responsible.updated', { date: updated })}
      </p>
    </Page>
  );
}
