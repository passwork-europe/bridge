// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type KeyboardEvent } from 'react';

import { t, useT } from '@/i18n';
import { currentPlace, parseCoordinates, type Place } from '@/lib/location';

import styles from './PlacePicker.module.css';
import { Segmented } from './LinkOptions';
import { PinIcon } from './Icons';

type Way = 'here' | 'typed';

/**
 * What to share as a place: where this device is now, or coordinates typed or pasted into one field. Nothing asks the device
 * for its position until Use my location is pressed.
 */
export function PlacePicker({ onPlace, onClose }: { readonly onPlace: (place: Place) => void; readonly onClose: () => void }): React.JSX.Element {
  useT();
  const [way, setWay] = useState<Way>('here');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const useHere = (): void => {
    setLocating(true);
    setError(null);
    currentPlace().then(
      (place) => {
        setLocating(false);
        onPlace(place);
      },
      (cause: unknown) => {
        setLocating(false);
        setError(t(cause instanceof Error && cause.message === 'denied' ? 'chatView.locationDenied' : 'chatView.locationUnavailable'));
      },
    );
  };

  const addTyped = (): void => {
    const place = parseCoordinates(typed);
    if (place === null) setError(t('placePicker.invalid'));
    else onPlace(place);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      addTyped();
    } else if (event.key === 'Escape') onClose();
  };

  return (
    <div className={styles.picker} data-testid="place-picker">
      <Segmented
        label={t('placePicker.label')}
        options={[
          { value: 'here', label: t('placePicker.here') },
          { value: 'typed', label: t('placePicker.typed') },
        ]}
        value={way}
        onChange={(next) => {
          setWay(next);
          setError(null);
        }}
      />
      {way === 'here' ? (
        <div className={styles.row}>
          <p className={styles.note}>{t('placePicker.hereNote')}</p>
          <button type="button" className={styles.go} onClick={useHere} disabled={locating} data-testid="place-here">
            <PinIcon size={16} />
            {t(locating ? 'placePicker.locating' : 'placePicker.useHere')}
          </button>
        </div>
      ) : (
        <div className={styles.row}>
          <label htmlFor="place-coordinates" className="visually-hidden">
            {t('placePicker.coordinates')}
          </label>
          <input
            id="place-coordinates"
            className={styles.input}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setError(null);
            }}
            onKeyDown={onKeyDown}
            placeholder="51.5007, -0.1246"
            inputMode="text"
            dir="ltr"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-invalid={error !== null}
            aria-describedby="place-help"
            data-testid="place-input"
          />
          <button type="button" className={styles.go} onClick={addTyped} disabled={typed.trim().length === 0} data-testid="place-add">
            {t('placePicker.add')}
          </button>
        </div>
      )}
      <p id="place-help" className={error === null ? styles.note : styles.error} role={error === null ? undefined : 'alert'}>
        {error ?? (way === 'typed' ? t('placePicker.typedNote') : '')}
      </p>
    </div>
  );
}
