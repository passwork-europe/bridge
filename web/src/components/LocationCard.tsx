// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from 'react';

import { t, useT } from '@/i18n';
import { embedUrl, formatPlace, mapUrl, type Place } from '@/lib/location';

import styles from './LocationCard.module.css';
import { CloseIcon, ExpandIcon, ExternalLinkIcon, MapIcon, PinIcon } from './Icons';
import { LocationMap } from './LocationMap';

/**
 * A shared place in a message. The card draws a tile and loads nothing from Google: the point goes to Google only when the
 * person presses Show map (the map then opens inside the card) or Open in Google Maps (Google's own page, in a new tab
 * with no referrer).
 */
export function LocationCard({ place }: { readonly place: Place }): React.JSX.Element {
  useT();
  const [shown, setShown] = useState(false);
  const [full, setFull] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  // the map makes the message taller: keep all of it in view, as the list only scrolls when a message arrives
  useEffect(() => {
    const el = card.current;
    if (shown && el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
  }, [shown]);
  return (
    <div ref={card} className={styles.card} data-testid="location-card">
      {shown && !full ? (
        <span className={styles.mapBox}>
        <iframe
          className={styles.map}
          src={embedUrl(place)}
          title={t('location.mapTitle')}
          sandbox="allow-scripts allow-same-origin"
          referrerPolicy="no-referrer"
          allow=""
          data-testid="location-map"
        />
        <button type="button" className={styles.expand} onClick={() => { setFull(true); }} aria-label={t('location.expand')} title={t('location.expand')} data-testid="location-expand">
          <ExpandIcon size={16} />
        </button>
        </span>
      ) : (
        <button type="button" className={styles.art} onClick={() => { setFull(true); }} aria-label={t('location.expand')} title={t('location.expand')} data-testid="location-tile">
          <span className={styles.grid} aria-hidden="true" />
          <PinIcon size={28} />
          <ExpandIcon size={16} className={styles.tileExpand} />
        </button>
      )}
      <span className={styles.text}>
        <span className={styles.title}>{t('location.title')}</span>
        <span className={styles.meta}>
          {formatPlace(place)}
          {place.accuracy === null ? '' : ` \u00b7 ${t('location.accuracy', { meters: String(place.accuracy) })}`}
        </span>
      </span>
      <span className={styles.actions}>
      <button
        type="button"
        className={styles.action}
        aria-expanded={shown}
        title={t(shown ? 'location.hideMap' : 'location.showMap')}
        onClick={() => {
          setShown((on) => !on);
        }}
        data-testid="location-toggle"
      >
        {shown ? <CloseIcon size={16} className={styles.icon} /> : <MapIcon size={18} className={styles.icon} />}
        <span className={styles.label}>{t(shown ? 'location.hideMap' : 'location.showMap')}</span>
      </button>
      <a className={styles.action} title={t('location.openGoogle')} href={mapUrl(place)} target="_blank" rel="noopener noreferrer" data-testid="location-open">
        <ExternalLinkIcon size={18} className={styles.icon} />
        <span className={styles.label}>{t('location.openGoogle')}</span>
      </a>
      </span>
      {full ? <LocationMap place={place} onClose={() => { setFull(false); }} /> : null}
    </div>
  );
}
