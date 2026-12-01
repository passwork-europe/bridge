// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useId, useRef, useState } from 'react';

import { useT } from '@/i18n';

import { DownloadIcon } from './Icons';
import styles from './offlineCopyNote.module.css';

export interface OfflineCopyNoteProps {
  /** The screen shows the copy this device keeps, because there is no connection (CHAT-OF-03). */
  readonly showingCopy: boolean;
  /** Messages written offline that wait to be posted. */
  readonly waiting: number;
  readonly onRemove: () => void;
  /** The chat head's square button class, so this one is the same size as its neighbours. */
  readonly buttonClassName: string;
}

/**
 * CHAT-OF-09: this device keeps an offline copy of the chat. A square button in the chat's head (a "saved" arrow, as an
 * app shows a download kept on the device) opens a small card that says so and holds the one-tap removal.
 */
export function OfflineCopyNote({ showingCopy, waiting, onRemove, buttonClassName }: OfflineCopyNoteProps): React.JSX.Element {
  const t = useT();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus({ preventScroll: true });
      }
    };
    const onPointer = (event: PointerEvent): void => {
      if (event.target instanceof Node && wrap.current && !wrap.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);
  const label = t('offlineCopy.kept');
  return (
    <div className={styles.wrap} ref={wrap}>
      <button
        ref={button}
        type="button"
        className={buttonClassName}
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-attention={showingCopy || waiting > 0 ? 'true' : undefined}
        onClick={() => {
          setOpen((on) => !on);
        }}
        data-testid="offline-copy"
      >
        <DownloadIcon size={16} />
      </button>
      {open ? (
        <div id={id} className={styles.card} role="group" aria-label={label} data-testid="offline-copy-note">
          <p className={styles.text}>
            {showingCopy ? t('offlineCopy.showing') : label}
            {waiting > 0 ? <span className={styles.waiting} data-testid="offline-copy-waiting">{t('offlineCopy.waiting', { n: waiting })}</span> : null}
          </p>
          <button
            type="button"
            className={styles.remove}
            onClick={() => {
              setOpen(false);
              button.current?.focus({ preventScroll: true });
              onRemove();
            }}
            data-testid="offline-copy-remove"
          >
            {t('offlineCopy.remove')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
