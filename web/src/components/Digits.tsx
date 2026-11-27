// SPDX-License-Identifier: AGPL-3.0-only
import styles from './Digits.module.css';
import type { DigitsProps } from './Digits.types';

/** A number as it stands in a text: digits, with the colons, points and commas between them. */
const NUMBER = /\d(?:[\d:.,]*\d)?/gu;

/**
 * A text whose numbers keep their width while they count (a countdown): every digit is drawn in a box of one width
 * (Digits.module.css). The words around a number stay as they are.
 *
 * What is read aloud, selected and copied is the number itself, kept out of sight beside its boxes. The boxes are for the eye alone:
 * a screen reader would stop at each one, so they are hidden from it and hold no text of their own (the styles draw the characters).
 */
export function Digits({ text }: DigitsProps): React.JSX.Element {
  const parts: React.ReactNode[] = [];
  let from = 0;
  for (const found of text.matchAll(NUMBER)) {
    const number = found[0];
    if (found.index > from) parts.push(text.slice(from, found.index));
    parts.push(
      <span key={found.index}>
        <span className="visually-hidden">{number}</span>
        <span className={styles.drawn} aria-hidden="true">
          {Array.from(number, (char, i) => (
            <span key={i} className={/\d/u.test(char) ? styles.digit : styles.mark} data-char={char} />
          ))}
        </span>
      </span>,
    );
    from = found.index + number.length;
  }
  if (from < text.length) parts.push(text.slice(from));
  return <>{parts}</>;
}
