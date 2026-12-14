// SPDX-License-Identifier: AGPL-3.0-only
import { PublicLink } from '@/components/PublicLink';

import { ArrowRightIcon, LockIcon, ShieldCheckIcon, AlertCircleIcon } from '@/components/Icons';
import { Page } from '@/components/Layout';
import ui from '@/components/ui.module.css';
import { t, useLocale, type MessageKey } from '@/i18n';
import { usePublicMeta } from '@/lib/pageMeta';

import styles from './ResponsibleUsePage.module.css';

/** Where a report goes: the same address as a security report (docs/SECURITY.md). */
const REPORT_ADDRESS = 'support@passwork.pro';
/** The day the text was last changed; change it with the text. */
const UPDATED = '2026-11-08';

interface Section {
  readonly id: string;
  readonly title: MessageKey;
  readonly paragraphs: readonly MessageKey[];
  readonly items?: readonly MessageKey[];
  /** a sentence after the list */
  readonly closing?: MessageKey;
}

const SECTIONS: readonly Section[] = [
  { id: 'purpose', title: 'responsible.s1Title', paragraphs: ['responsible.s1P1', 'responsible.s1P2'] },
  {
    id: 'stand',
    title: 'responsible.s2Title',
    paragraphs: ['responsible.s2P1'],
    items: ['responsible.s2I1', 'responsible.s2I2', 'responsible.s2I3', 'responsible.s2I4', 'responsible.s2I5', 'responsible.s2I6'],
    closing: 'responsible.s2P2',
  },
  { id: 'misuse', title: 'responsible.s3Title', paragraphs: ['responsible.s3P1', 'responsible.s3P2'] },
  { id: 'responsibility', title: 'responsible.s4Title', paragraphs: ['responsible.s4P1', 'responsible.s4P2', 'responsible.s4P3'] },
];

const AFTER: readonly Section[] = [
  { id: 'report', title: 'responsible.s6Title', paragraphs: ['responsible.s6P1', 'responsible.s6P2'] },
  { id: 'law', title: 'responsible.s7Title', paragraphs: ['responsible.s7P1', 'responsible.s7P2'] },
  { id: 'scope', title: 'responsible.s8Title', paragraphs: ['responsible.s8P1'] },
];

const GLANCE: readonly { readonly title: MessageKey; readonly text: MessageKey }[] = [
  { title: 'responsible.glance1Title', text: 'responsible.glance1Text' },
  { title: 'responsible.glance2Title', text: 'responsible.glance2Text' },
  { title: 'responsible.glance3Title', text: 'responsible.glance3Text' },
];

const CANNOT: readonly MessageKey[] = ['responsible.cannot1', 'responsible.cannot2', 'responsible.cannot3'];
const CAN: readonly MessageKey[] = ['responsible.can1', 'responsible.can2', 'responsible.can3'];

function SectionView({ section }: { readonly section: Section }): React.JSX.Element {
  return (
    <section className={styles.section} aria-labelledby={`${section.id}-title`}>
      <h2 id={`${section.id}-title`} className={styles.sectionTitle}>
        {t(section.title)}
      </h2>
      <div className={styles.prose}>
        {section.paragraphs.map((key) => (
          <p key={key}>
            {t(key, { address: REPORT_ADDRESS })}
          </p>
        ))}
        {section.items ? (
          <ul className={styles.list}>
            {section.items.map((key) => (
              <li key={key}>{t(key)}</li>
            ))}
          </ul>
        ) : null}
        {section.closing ? <p>{t(section.closing)}</p> : null}
      </div>
    </section>
  );
}

/**
 * The manifesto: what Bridge is for, where the project stands on illegal use, who is responsible for what, what the
 * service can and cannot do, and how to report abuse. The same text, in English, is `docs/legal/responsible-use.md`; a
 * change to one is a change to the other.
 */
export function ResponsibleUsePage(): React.JSX.Element {
  const { code: language } = useLocale();
  usePublicMeta('/responsible-use', t('responsible.docTitle'), t('responsible.lead'), { ogType: 'article' });
  const updated = new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${UPDATED}T00:00:00Z`));
  const [purpose, stand, misuse, responsibility] = SECTIONS;

  return (
    <Page>
      <section className={styles.hero}>
        <p className={styles.eyebrow}>{t('responsible.eyebrow')}</p>
        <h1 className={styles.title}>{t('responsible.title')}</h1>
        <p className={styles.lead}>{t('responsible.lead')}</p>
        <div className={styles.actions}>
          <a href={`mailto:${REPORT_ADDRESS}?subject=Bridge%20abuse%20report`} className={ui.btn} data-testid="report-abuse">
            {t('responsible.report')}
          </a>
          <PublicLink to="/" className={[ui.btn, ui.secondary].filter((name) => name !== undefined).join(' ')}>
            {t('responsible.back')}
            <ArrowRightIcon size={16} />
          </PublicLink>
        </div>
        <ul className={styles.glance} aria-label={t('responsible.glanceLabel')}>
          {GLANCE.map((item, index) => (
            <li key={item.title} className={styles.glanceItem}>
              <span className={styles.glanceIcon} aria-hidden="true">
                {index === 0 ? <ShieldCheckIcon size={18} /> : index === 1 ? <LockIcon size={18} /> : <AlertCircleIcon size={18} />}
              </span>
              <strong>{t(item.title)}</strong>
              <span>{t(item.text)}</span>
            </li>
          ))}
        </ul>
      </section>

      {purpose && <SectionView section={purpose} />}
      {stand && <SectionView section={stand} />}
      {misuse && <SectionView section={misuse} />}
      {responsibility && <SectionView section={responsibility} />}

      <section className={styles.section} aria-labelledby="can-title">
        <h2 id="can-title" className={styles.sectionTitle}>
          {t('responsible.s5Title')}
        </h2>
        <div className={styles.prose}>
          <div className={styles.columns}>
            <div className={styles.column}>
              <h3>{t('responsible.cannotTitle')}</h3>
              <ul className={styles.list}>
                {CANNOT.map((key) => (
                  <li key={key}>{t(key)}</li>
                ))}
              </ul>
            </div>
            <div className={styles.column}>
              <h3>{t('responsible.canTitle')}</h3>
              <ul className={styles.list}>
                {CAN.map((key) => (
                  <li key={key}>{t(key)}</li>
                ))}
              </ul>
            </div>
          </div>
          <p>{t('responsible.s5P1')}</p>
        </div>
      </section>

      {AFTER.map((section) => (
        <SectionView key={section.id} section={section} />
      ))}

      <p className={styles.updated} data-testid="responsible-updated">
        {t('responsible.updated', { date: updated })}
      </p>
    </Page>
  );
}
