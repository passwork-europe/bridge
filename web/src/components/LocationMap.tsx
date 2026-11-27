// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useModalFocus } from '@/hooks/useModalFocus';
import { t, useT } from '@/i18n';
import { DEFAULT_ZOOM, embedUrl, formatPlace, mapProvider, mapUrl, MAX_ZOOM, MIN_ZOOM, type Place } from '@/lib/location';
import { useLatest } from '@/lib/useLatest';

import styles from './LocationMap.module.css';
import { CloseIcon, MinusIcon, PlusIcon } from './Icons';

/**
 * The shared place's map over the whole window: the provider's own map, which moves and zooms by touch, mouse and keys.
 * The head and its buttons stay put; Escape or Close returns to the chat. It opens only from the card's Expand button,
 * so the provider has been asked for the point by the person who pressed it.
 */
export function LocationMap({ place, onClose }: { readonly place: Place; readonly onClose: () => void }): React.JSX.Element {
  useT();
  const provider = mapProvider();
  const close = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);

  // the focus goes to Close once, when the map opens: the chat behind draws itself again every second and hands over a new
  // onClose each time, and that must not take the focus back from where the person put it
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
  // Tab stays on the map's screen, and the focus returns to the tile that opened it
  useModalFocus(box);

  return createPortal(
    <div ref={box} className={styles.screen} role="dialog" aria-modal="true" aria-label={t('location.fullTitle')} data-testid="location-full">
      <div className={styles.head}>
        <span className={styles.text}>
          <span className={styles.title}>{t('location.title')}</span>
          <span className={styles.meta}>{formatPlace(place)}</span>
        </span>
        <a className={styles.link} href={mapUrl(place, provider)} target="_blank" rel="noopener noreferrer" data-testid="location-full-open">
          {t(provider === 'yandex' ? 'location.openYandex' : 'location.openGoogle')}
        </a>
        <button ref={close} type="button" className={styles.close} onClick={onClose} aria-label={t('location.closeMap')} title={t('location.closeMap')} data-testid="location-full-close">
          <CloseIcon size={18} />
        </button>
      </div>
      <div className={styles.body}>
        <iframe key={zoom} className={styles.frame} src={embedUrl(place, provider, zoom)} title={t('location.mapTitle')} sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer" allow="" data-testid="location-full-map" />
        <div className={styles.zoom} role="group" aria-label={t('location.zoom')}>
          <button type="button" className={styles.zoomButton} onClick={() => { setZoom((z) => Math.min(MAX_ZOOM, z + 1)); }} disabled={zoom >= MAX_ZOOM} aria-label={t('location.zoomIn')} title={t('location.zoomIn')} data-testid="location-zoom-in">
            <PlusIcon size={18} />
          </button>
          <button type="button" className={styles.zoomButton} onClick={() => { setZoom((z) => Math.max(MIN_ZOOM, z - 1)); }} disabled={zoom <= MIN_ZOOM} aria-label={t('location.zoomOut')} title={t('location.zoomOut')} data-testid="location-zoom-out">
            <MinusIcon size={18} />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
