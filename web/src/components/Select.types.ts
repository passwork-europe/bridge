// SPDX-License-Identifier: AGPL-3.0-only
export interface SelectOption {
  readonly value: string;
  readonly label: string;
  /** the language and direction of the label, when it differs from the page's (a language named in itself) */
  readonly lang?: string;
  readonly dir?: 'ltr' | 'rtl';
}

export interface SelectProps {
  /** the id of the trigger, so that a `<label htmlFor>` names it */
  readonly id: string;
  readonly options: readonly SelectOption[];
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly testId?: string;
}
