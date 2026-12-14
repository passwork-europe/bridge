// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import { useModalFocus } from '@/hooks/useModalFocus';
import { useT } from '@/i18n';
import { useLatest } from '@/lib/useLatest';
import { currentPlatform, IOS_APP, MAC_DIRECT } from './appLinks';
import { BridgeAppIcon, CloseIcon, DownloadIcon, MonitorIcon, PhoneIcon } from './Icons';
import styles from './Layout.module.css';
import ui from './ui.module.css';

/**
 * The apps, as one list of rows: on a Mac the first row is the Mac app with its Download button, then iPhone and iPad with theirs,
 * and under a hairline the desktop and Android apps still to come. Every row is one shape; elsewhere than a Mac the first row is left out.
 * Both buttons open an address on bridge.passwork.pro, which redirects.
 */
export function DownloadDialog({ onClose }: { readonly onClose: () => void }): React.JSX.Element {
  const t = useT();
  const id = useId();
  const close = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const mine = currentPlatform();
  const later = [
    { key: 'windows', Icon: MonitorIcon, name: t('downloadDialog.windows') },
    { key: 'linux', Icon: MonitorIcon, name: t('downloadDialog.linux') },
    { key: 'android', Icon: PhoneIcon, name: t('downloadDialog.android') },
  ];
  // over the middle of the app card rather than the middle of the screen — on a tall screen the card sits high —
  // while staying 16 px clear of the screen's edges; decided once, before the first paint
  useLayoutEffect(() => {
    const card = document.querySelector('[data-layout-root] main section');
    const el = box.current;
    if (!card || !el) return;
    const viewport = window.innerHeight;
    const rect = card.getBoundingClientRect();
    const wanted = (Math.max(rect.top, 0) + Math.min(rect.bottom, viewport)) / 2 - viewport / 2;
    const room = Math.max(0, (viewport - el.offsetHeight) / 2 - 16);
    const shift = Math.round(Math.max(-room, Math.min(room, wanted)));
    if (shift !== 0) el.style.translate = `0 ${String(shift)}px`;
  }, []);

  // the focus goes to Close once, when the window opens: the page's head hands over a new onClose each time it draws itself
  // again, and that must not take the focus back from where the person put it
  const leave = useLatest(onClose);
  useEffect(() => {
    close.current?.focus();
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') leave.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [leave]);
  // Tab stays inside the window, and the focus returns to the button that opened it
  useModalFocus(box);

  // rendered at the end of the page, not inside the header, so it sits over the whole page, centred on it
  return createPortal(
    <div
      className={ui.backdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`} className={[ui.modal, styles.download].join(' ')} data-testid="download-dialog" ref={box}>
        <button ref={close} type="button" className={styles.downloadClose} aria-label={t('common.close')} onClick={onClose}>
          <CloseIcon size={16} />
        </button>
        <div className={ui.modalHead}>
          <BridgeAppIcon size={56} className={styles.downloadIcon} />
          <h2 id={`${id}-title`} className={styles.downloadTitle}>
            {t('downloadDialog.title')}
          </h2>
          <p id={`${id}-text`} className={styles.downloadText}>
            {t('downloadDialog.text')}
          </p>
        </div>
        <div className={[ui.modalBody, styles.downloadList].join(' ')} tabIndex={0}>
          <ul className={styles.downloadGroup}>
            {mine === null ? null : (
              <li>
                <div className={styles.downloadRow} data-testid="download-mac">
                  <span className={styles.downloadDevice} aria-hidden="true">
                    <MonitorIcon size={20} />
                  </span>
                  <span className={styles.downloadName}>
                    <span id={`${id}-mac-name`}>{t('downloadDialog.mac')}</span>
                    <span className={styles.downloadRequires}>{MAC_DIRECT.requires()}</span>
                  </span>
                  <a className={[ui.btn, styles.downloadMain].join(' ')} href={MAC_DIRECT.href} data-testid="download-main" aria-labelledby={`${id}-mac-name ${id}-mac-download`}>
                    <DownloadIcon size={18} />
                    <span id={`${id}-mac-download`}>{t('downloadDialog.download')}</span>
                  </a>
                </div>
              </li>
            )}
            <li>
              <div className={styles.downloadRow} data-testid="download-soon">
                <span className={styles.downloadDevice} aria-hidden="true">
                  <PhoneIcon size={20} />
                </span>
                <span className={styles.downloadName}>
                  <span id={`${id}-ios-name`}>{IOS_APP.name}</span>
                  <span className={styles.downloadRequires}>{IOS_APP.requires}</span>
                </span>
                <a className={[ui.btn, styles.downloadMain].join(' ')} href={IOS_APP.href} data-testid="download-ios" aria-labelledby={`${id}-ios-name ${id}-ios-download`}>
                  <DownloadIcon size={18} />
                  <span id={`${id}-ios-download`}>{t('downloadDialog.download')}</span>
                </a>
              </div>
            </li>
          </ul>
          <ul className={[styles.downloadGroup, styles.downloadLater].join(' ')} aria-label={t('downloadDialog.comingSoon')}>
            {later.map(({ key, Icon, name }) => (
              <li key={key}>
                <div className={styles.downloadRow} data-testid="download-later">
                  <span className={styles.downloadDevice} aria-hidden="true">
                    <Icon size={20} />
                  </span>
                  <span className={styles.downloadName}>{name}</span>
                  <span className={styles.downloadSoon}>{t('downloadDialog.soon')}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>,
    document.body,
  );
}

